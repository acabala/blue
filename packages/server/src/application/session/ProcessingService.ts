import { eq, and, gt, asc, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { blue, documentProcessor } from '../../infrastructure/blue/BlueContext.js';
import { serializeNode, deserializeNode } from '../../infrastructure/blue/DocumentStateSerializer.js';
import {
  documentSessions,
  timelineEntries,
  sessionProcessingLog,
} from '../../infrastructure/db/drizzle/schema.js';

/**
 * ProcessingService — guarantees deterministic document session processing.
 *
 * Determinism is ensured by four pillars:
 *
 * 1. CANONICAL ORDERING: entries are always processed in sequence_number order.
 *    sequence_number is assigned atomically (MAX+1 with FOR UPDATE on parent timeline),
 *    so it is the authoritative source of truth for event order.
 *
 * 2. PESSIMISTIC LOCKING: SELECT...FOR UPDATE on the session row prevents two
 *    transactions from processing the same session concurrently.
 *
 * 3. EPOCH CURSOR: current_epoch tracks the last processed sequence_number.
 *    If a transaction rolls back (crash, error), epoch stays unchanged — retry
 *    is safe and will re-process from the same point, yielding identical results.
 *
 * 4. PURE FUNCTION: documentProcessor.processDocument(doc, event) is deterministic.
 *    Same document state + same event always produces the same output.
 */
export class ProcessingService {
  constructor(private db: NodePgDatabase) {}

  /**
   * Process all pending timeline entries for a given session.
   *
   * Safe to call concurrently — FOR UPDATE serializes execution per session.
   * Safe to retry — epoch cursor ensures idempotent re-processing.
   */
  async processSession(sessionId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      // PILLAR 2: Acquire exclusive lock on the session row.
      // Any concurrent call blocks here until this transaction completes.
      const sessionRows = await tx.execute(sql`
        SELECT id, timeline_id, current_epoch, current_state, lock_version, status, source_document
        FROM document_sessions
        WHERE id = ${sessionId}
        FOR UPDATE
      `);

      const sessionRow = sessionRows.rows[0] as {
        id: string;
        timeline_id: string;
        current_epoch: string;
        current_state: Record<string, unknown>;
        lock_version: string;
        status: string;
        source_document: string;
      } | undefined;

      if (!sessionRow) return;
      if (sessionRow.status === 'error') return;

      const currentEpoch = Number(sessionRow.current_epoch);
      const lockVersion = Number(sessionRow.lock_version);

      // PILLAR 1: Fetch all unprocessed entries in strict sequence_number order.
      // current_epoch = last processed sequence_number (0 = only initialized, not yet processed).
      const pending = await tx
        .select()
        .from(timelineEntries)
        .where(
          and(
            eq(timelineEntries.timelineId, sessionRow.timeline_id),
            gt(timelineEntries.sequenceNumber, currentEpoch),
          ),
        )
        .orderBy(asc(timelineEntries.sequenceNumber));

      if (pending.length === 0) return;

      // PILLAR 3 & 4: Process entries one by one in canonical order.
      // DocumentProcessor.processDocument is a pure function — same input = same output.
      let currentDoc = deserializeNode(sessionRow.current_state);
      let epoch = currentEpoch;

      for (const entry of pending) {
        const stateBefore = serializeNode(currentDoc);

        // The entry was stored as a serialized BlueNode (via serializeNode in the route).
        // We reconstruct it directly as a plain object — no type validation needed here.
        // blue.resolve() merges type definitions from the repository.
        // Restore the BlueNode from its serialized JSON form.
        // The entry was stored via serializeNode(blue.yamlToNode(yaml)), so its
        // type field contains a proper blueId — jsonValueToNode can restore it safely.
        const entryNode = deserializeNode(entry.entryData as Record<string, unknown>);
        const resolvedEntry = blue.resolve(entryNode);

        // Pure function: deterministic state transition
        const result = await documentProcessor.processDocument(currentDoc, resolvedEntry);

        epoch = entry.sequenceNumber;
        currentDoc = result.document;

        // Append immutable audit log entry — one per processed entry
        await tx.insert(sessionProcessingLog).values({
          sessionId,
          epoch,
          entryId: entry.id,
          stateBefore,
          stateAfter: serializeNode(currentDoc),
          triggeredEvents: result.triggeredEvents.map((e) => serializeNode(e)),
        });
      }

      // PILLAR 3: Advance epoch cursor and persist new state atomically.
      // If this transaction rolls back, epoch stays at its previous value —
      // the next retry will re-process the same entries and reach the same state.
      await tx
        .update(documentSessions)
        .set({
          currentEpoch: epoch,
          currentState: serializeNode(currentDoc),
          lockVersion: lockVersion + 1,
          status: 'idle',
          updatedAt: new Date(),
        })
        .where(eq(documentSessions.id, sessionId));
    });
  }

  /**
   * Process all non-errored sessions listening to a given timeline.
   * Called synchronously after a new timeline entry is written.
   *
   * Production note: this would be replaced by SQS FIFO messages
   * (MessageGroupId = sessionId) to decouple write latency from processing.
   * The determinism guarantee lives entirely in the DB layer, not here.
   */
  async processSessionsForTimeline(timelineId: string): Promise<void> {
    const sessions = await this.db
      .select({ id: documentSessions.id })
      .from(documentSessions)
      .where(
        and(
          eq(documentSessions.timelineId, timelineId),
          sql`${documentSessions.status} != 'error'`,
        ),
      );

    for (const { id } of sessions) {
      await this.processSession(id);
    }
  }
}
