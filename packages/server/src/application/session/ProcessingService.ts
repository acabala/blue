import { eq, and, gt, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { blue, documentProcessor } from '../../infrastructure/blue/BlueContext.js';
import { serializeNode, deserializeNode } from '../../infrastructure/blue/DocumentStateSerializer.js';
import {
  documentSessions,
  timelineEntries,
  sessionProcessingLog,
  documentGroupTimelines,
} from '../../infrastructure/db/drizzle/schema.js';
import type { SocketServer, SessionUpdatedPayload, SessionLogEntryPayload } from '../../infrastructure/websocket/SocketServer.js';

/**
 * ProcessingService — guarantees deterministic multi-timeline document session processing.
 *
 * Four pillars of determinism:
 * 1. CANONICAL ORDERING: entries merged across timelines, sorted by (created_at, timeline_id, sequence_number).
 * 2. PESSIMISTIC LOCKING: SELECT...FOR UPDATE on session row prevents concurrent processing.
 * 3. EPOCH CURSOR: processed_epochs JSONB map tracks last-processed seq per timeline.
 *    currentEpoch is a step counter (total entries processed). Both updated atomically.
 * 4. PURE FUNCTION: documentProcessor.processDocument(doc, event) is deterministic.
 */
export class ProcessingService {
  constructor(
    private db: NodePgDatabase,
    private socketServer?: SocketServer,
  ) {}

  async processSession(sessionId: string): Promise<void> {
    let documentGroupId: string | null = null;
    let sessionUpdate: SessionUpdatedPayload | null = null;
    const logEntries: SessionLogEntryPayload[] = [];

    try {
    await this.db.transaction(async (tx) => {
      // PILLAR 2: Exclusive lock on session row
      const sessionRows = await tx.execute(sql`
        SELECT id, document_group_id, current_epoch, processed_epochs, current_state, lock_version, status, source_document
        FROM document_sessions
        WHERE id = ${sessionId}
        FOR UPDATE
      `);

      const sessionRow = sessionRows.rows[0] as {
        id: string;
        document_group_id: string;
        current_epoch: string;
        processed_epochs: Record<string, number>;
        current_state: Record<string, unknown>;
        lock_version: string;
        status: string;
        source_document: string;
      } | undefined;

      if (!sessionRow || sessionRow.status === 'error') return;

      documentGroupId = sessionRow.document_group_id;
      const currentEpoch = Number(sessionRow.current_epoch);
      const lockVersion = Number(sessionRow.lock_version);
      const processedEpochs: Record<string, number> = sessionRow.processed_epochs ?? {};

      // Get all timelines for this document group
      const groupTimelineRows = await tx
        .select({ timelineId: documentGroupTimelines.timelineId })
        .from(documentGroupTimelines)
        .where(eq(documentGroupTimelines.documentGroupId, sessionRow.document_group_id));

      if (groupTimelineRows.length === 0) return;

      // PILLAR 1: Fetch pending entries from each timeline, then merge and sort
      const allPending: (typeof timelineEntries.$inferSelect)[] = [];
      for (const { timelineId } of groupTimelineRows) {
        const cursor = processedEpochs[timelineId] ?? 0;
        const entries = await tx
          .select()
          .from(timelineEntries)
          .where(
            and(
              eq(timelineEntries.timelineId, timelineId),
              gt(timelineEntries.sequenceNumber, cursor),
            ),
          );
        allPending.push(...entries);
      }

      // Deterministic total order: (created_at ASC, timeline_id ASC, sequence_number ASC)
      allPending.sort((a, b) => {
        const tDiff = a.createdAt.getTime() - b.createdAt.getTime();
        if (tDiff !== 0) return tDiff;
        const idCmp = a.timelineId.localeCompare(b.timelineId);
        if (idCmp !== 0) return idCmp;
        return a.sequenceNumber - b.sequenceNumber;
      });

      if (allPending.length === 0) return;

      // PILLAR 4: Process each entry with the pure document processor
      let currentDoc = deserializeNode(sessionRow.current_state);
      let epoch = currentEpoch;
      const updatedEpochs = { ...processedEpochs };

      for (const entry of allPending) {
        const stateBefore = serializeNode(currentDoc);
        const entryNode = deserializeNode(entry.entryData as Record<string, unknown>);
        const resolvedEntry = blue.resolve(entryNode);

        const result = await documentProcessor.processDocument(currentDoc, resolvedEntry);

        epoch += 1; // step counter
        currentDoc = result.document;
        updatedEpochs[entry.timelineId] = entry.sequenceNumber;

        const stateAfter = serializeNode(currentDoc);
        const triggeredEvents = result.triggeredEvents.map((e) => serializeNode(e));

        await tx.insert(sessionProcessingLog).values({
          sessionId,
          epoch,
          entryId: entry.id,
          stateBefore,
          stateAfter,
          triggeredEvents,
        });

        logEntries.push({ sessionId, epoch, entryId: entry.id, stateBefore, stateAfter, triggeredEvents });
      }

      const finalState = serializeNode(currentDoc);

      // PILLAR 3: Advance epoch cursors and persist atomically
      await tx
        .update(documentSessions)
        .set({
          currentEpoch: epoch,
          processedEpochs: updatedEpochs,
          currentState: finalState,
          lockVersion: lockVersion + 1,
          status: 'idle',
          updatedAt: new Date(),
        })
        .where(eq(documentSessions.id, sessionId));

      sessionUpdate = { sessionId, status: 'idle', step: epoch, currentState: finalState };
    });
    } catch (err) {
      // Mark as error only if not already successfully committed to 'idle' by a concurrent call.
      // Conditional update prevents the catch block (which runs after the transaction rollback
      // releases the FOR UPDATE lock) from overwriting a successful concurrent processSession.
      await this.db
        .update(documentSessions)
        .set({
          status: 'error',
          errorMessage: err instanceof Error ? err.message : String(err),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(documentSessions.id, sessionId),
            sql`${documentSessions.status} != 'idle'`,
          ),
        );
      return;
    }

    // Emit after transaction commits — never on partial state
    if (this.socketServer && documentGroupId && sessionUpdate) {
      this.socketServer.emitSessionUpdated(documentGroupId, sessionUpdate);
      for (const entry of logEntries) {
        this.socketServer.emitSessionLogEntry(documentGroupId, entry);
      }
    }
  }

  /**
   * Trigger processing for all non-errored sessions in document groups
   * that contain the given timeline.
   * Called synchronously after a new timeline entry is written.
   * Production: replace with SQS FIFO messages (MessageGroupId = sessionId).
   */
  async processSessionsForDocumentGroups(timelineId: string): Promise<void> {
    const groupRows = await this.db
      .selectDistinct({ documentGroupId: documentGroupTimelines.documentGroupId })
      .from(documentGroupTimelines)
      .where(eq(documentGroupTimelines.timelineId, timelineId));

    for (const { documentGroupId } of groupRows) {
      const sessions = await this.db
        .select({ id: documentSessions.id })
        .from(documentSessions)
        .where(
          and(
            eq(documentSessions.documentGroupId, documentGroupId),
            sql`${documentSessions.status} != 'error'`,
          ),
        );

      for (const { id } of sessions) {
        try {
          await this.processSession(id);
        } catch {
          // One session failing must not block others in the same document group
        }
      }
    }
  }
}
