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
 * Processes pending timeline entries for a document session.
 *
 * Design decisions worth noting:
 * - SELECT FOR UPDATE on the session row serialises concurrent calls — only one
 *   worker processes a session at a time, the other waits then finds nothing pending.
 * - All sessions in a document group read from ALL timelines and sort by
 *   (created_at, timeline_id, sequence_number), so they always apply entries in the
 *   same order and converge to identical state.
 * - processed_epochs tracks the last-seen sequence number per timeline. On rollback
 *   it stays unchanged, so the next call re-processes from the same point safely.
 */
export class ProcessingService {
  constructor(
    private db: NodePgDatabase,
    private socketServer?: SocketServer,
  ) {}

  setSocketServer(ss: SocketServer): void {
    this.socketServer = ss;
  }

  async processSession(sessionId: string): Promise<void> {
    type WsPayload = {
      documentGroupId: string;
      sessionUpdate: SessionUpdatedPayload;
      logEntries: SessionLogEntryPayload[];
    };

    let wsPayload: WsPayload | null = null;

    try {
      wsPayload = await this.db.transaction(async (tx) => {
        // FOR UPDATE serialises concurrent calls — the second caller blocks here until
        // the first commits, then finds nothing pending and exits.
        const [session] = await tx
          .select()
          .from(documentSessions)
          .where(eq(documentSessions.id, sessionId))
          .for('update');
        if (!session || session.status === 'error') return null;

        const groupTimelines = await tx
          .select({ timelineId: documentGroupTimelines.timelineId })
          .from(documentGroupTimelines)
          .where(eq(documentGroupTimelines.documentGroupId, session.documentGroupId));

        if (groupTimelines.length === 0) return null;

        const processedEpochs: Record<string, number> = (session.processedEpochs as Record<string, number>) ?? {};
        const allPending: (typeof timelineEntries.$inferSelect)[] = [];

        for (const { timelineId } of groupTimelines) {
          const entries = await tx
            .select()
            .from(timelineEntries)
            .where(and(
              eq(timelineEntries.timelineId, timelineId),
              gt(timelineEntries.sequenceNumber, processedEpochs[timelineId] ?? 0),
            ));
          allPending.push(...entries);
        }

        if (allPending.length === 0) return null;

        // Deterministic total order: (created_at ASC, timeline_id ASC, sequence_number ASC)
        allPending.sort((a, b) => {
          const tDiff = a.createdAt.getTime() - b.createdAt.getTime();
          if (tDiff !== 0) return tDiff;
          const idCmp = a.timelineId.localeCompare(b.timelineId);
          if (idCmp !== 0) return idCmp;
          return a.sequenceNumber - b.sequenceNumber;
        });

        let currentDoc = deserializeNode(session.currentState as Record<string, unknown>);
        let epoch = session.currentEpoch;
        const updatedEpochs = { ...processedEpochs };
        const logEntries: SessionLogEntryPayload[] = [];

        for (const entry of allPending) {
          const stateBefore = serializeNode(currentDoc);
          const resolvedEntry = blue.resolve(deserializeNode(entry.entryData as Record<string, unknown>));
          const result = await documentProcessor.processDocument(currentDoc, resolvedEntry);

          epoch += 1;
          currentDoc = result.document;
          updatedEpochs[entry.timelineId] = Math.max(updatedEpochs[entry.timelineId] ?? 0, entry.sequenceNumber);

          const stateAfter = serializeNode(currentDoc);
          const triggeredEvents = result.triggeredEvents.map((e) => serializeNode(e));

          await tx.insert(sessionProcessingLog).values({ sessionId, epoch, entryId: entry.id, stateBefore, stateAfter, triggeredEvents });
          logEntries.push({ sessionId, epoch, entryId: entry.id, stateBefore, stateAfter, triggeredEvents });
        }

        const finalState = serializeNode(currentDoc);

        // lockVersion guard: defense-in-depth against any concurrent update that slipped
        // past the FOR UPDATE lock. If this update finds 0 rows, the log inserts above
        // already violated the unique (sessionId, epoch) constraint — so this path is
        // only reached if FOR UPDATE somehow failed to serialise, which should not happen.
        await tx
          .update(documentSessions)
          .set({ currentEpoch: epoch, processedEpochs: updatedEpochs, currentState: finalState, lockVersion: session.lockVersion + 1, status: 'idle', updatedAt: new Date() })
          .where(and(
            eq(documentSessions.id, sessionId),
            eq(documentSessions.lockVersion, session.lockVersion),
          ));

        return { documentGroupId: session.documentGroupId, sessionUpdate: { sessionId, status: 'idle', step: epoch, currentState: finalState }, logEntries };
      });
    } catch (err) {
      // Conditional update prevents overwriting a successful concurrent processSession:
      // after our transaction rolls back, another call may have committed 'idle' before
      // this catch block runs.
      await this.db
        .update(documentSessions)
        .set({ status: 'error', errorMessage: err instanceof Error ? err.message : String(err), updatedAt: new Date() })
        .where(and(eq(documentSessions.id, sessionId), sql`${documentSessions.status} != 'idle'`));
      return;
    }

    // Emit after transaction commits — never on partial state
    if (wsPayload && this.socketServer) {
      this.socketServer.emitSessionUpdated(wsPayload.documentGroupId, wsPayload.sessionUpdate);
      for (const entry of wsPayload.logEntries) {
        this.socketServer.emitSessionLogEntry(wsPayload.documentGroupId, entry);
      }
    }
  }

  /**
   * Trigger processing for all non-errored sessions in document groups
   * that contain the given timeline.
   * Called synchronously after a new timeline entry is written.
   */
  async processSessionsForDocumentGroups(timelineId: string): Promise<void> {
    const sessions = await this.db
      .selectDistinct({ id: documentSessions.id })
      .from(documentSessions)
      .innerJoin(documentGroupTimelines, eq(documentGroupTimelines.documentGroupId, documentSessions.documentGroupId))
      .where(and(
        eq(documentGroupTimelines.timelineId, timelineId),
        sql`${documentSessions.status} != 'error'`,
      ));

    for (const { id } of sessions) {
      try {
        await this.processSession(id);
      } catch {
        // one failing session must not block others in the same document group
      }
    }
  }
}
