import { eq, asc, and, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { SessionRepository } from '../../../domain/session/SessionRepository.js';
import type { DocumentSession, SessionStatus } from '../../../domain/session/DocumentSession.js';
import type { ProcessingLog } from '../../../domain/session/ProcessingLog.js';
import { documentSessions, sessionProcessingLog, documentGroupTimelines } from '../drizzle/schema.js';

export class PgSessionRepository implements SessionRepository {
  constructor(private db: NodePgDatabase) {}

  async create(data: Omit<DocumentSession, 'id' | 'createdAt' | 'updatedAt'>): Promise<DocumentSession> {
    const [row] = await this.db
      .insert(documentSessions)
      .values({
        documentGroupId: data.documentGroupId,
        channelName: data.channelName,
        timelineId: data.timelineId,
        ownerId: data.ownerId,
        sourceDocument: data.sourceDocument,
        currentState: data.currentState,
        currentEpoch: data.currentEpoch,
        processedEpochs: data.processedEpochs,
        lockVersion: data.lockVersion,
        status: data.status,
        errorMessage: data.errorMessage,
      })
      .returning();
    return this.mapSession(row);
  }

  async findById(id: string): Promise<DocumentSession | null> {
    const [row] = await this.db
      .select()
      .from(documentSessions)
      .where(eq(documentSessions.id, id))
      .limit(1);
    return row ? this.mapSession(row) : null;
  }

  async findByDocumentGroupId(documentGroupId: string): Promise<DocumentSession[]> {
    const rows = await this.db
      .select()
      .from(documentSessions)
      .where(eq(documentSessions.documentGroupId, documentGroupId));
    return rows.map((r) => this.mapSession(r));
  }

  async findByTimelineId(timelineId: string): Promise<DocumentSession[]> {
    const rows = await this.db
      .select()
      .from(documentSessions)
      .where(eq(documentSessions.timelineId, timelineId));
    return rows.map((r) => this.mapSession(r));
  }

  async updateState(
    id: string,
    currentEpoch: number,
    processedEpochs: Record<string, number>,
    currentState: Record<string, unknown>,
    status: DocumentSession['status'],
    expectedLockVersion: number,
    errorMessage?: string | null,
  ): Promise<DocumentSession | null> {
    const [row] = await this.db
      .update(documentSessions)
      .set({
        currentEpoch,
        processedEpochs,
        currentState,
        status,
        lockVersion: expectedLockVersion + 1,
        errorMessage: errorMessage ?? null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(documentSessions.id, id),
          eq(documentSessions.lockVersion, expectedLockVersion),
        ),
      )
      .returning();
    return row ? this.mapSession(row) : null;
  }

  async appendProcessingLog(data: Omit<ProcessingLog, 'id' | 'processedAt'>): Promise<ProcessingLog> {
    const [row] = await this.db
      .insert(sessionProcessingLog)
      .values({
        sessionId: data.sessionId,
        epoch: data.epoch,
        entryId: data.entryId,
        stateBefore: data.stateBefore,
        stateAfter: data.stateAfter,
        triggeredEvents: data.triggeredEvents,
      })
      .returning();
    return this.mapLog(row);
  }

  async getProcessingLog(sessionId: string): Promise<ProcessingLog[]> {
    const rows = await this.db
      .select()
      .from(sessionProcessingLog)
      .where(eq(sessionProcessingLog.sessionId, sessionId))
      .orderBy(asc(sessionProcessingLog.epoch));
    return rows.map((r) => this.mapLog(r));
  }

  async createDocumentGroupTimelines(
    documentGroupId: string,
    timelines: { timelineId: string; channelName: string }[],
  ): Promise<void> {
    if (timelines.length === 0) return;
    await this.db
      .insert(documentGroupTimelines)
      .values(timelines.map((t) => ({
        documentGroupId,
        timelineId: t.timelineId,
        channelName: t.channelName,
      })))
      .onConflictDoNothing();
  }

  async invalidateSessionsForTimeline(timelineId: string): Promise<void> {
    // Find affected document groups BEFORE cascade removes the lookup rows
    const groups = await this.db
      .selectDistinct({ documentGroupId: documentGroupTimelines.documentGroupId })
      .from(documentGroupTimelines)
      .where(eq(documentGroupTimelines.timelineId, timelineId));

    for (const { documentGroupId } of groups) {
      // All sessions in the group are poisoned, not just those whose own timelineId
      // matches — because every session in the group processes entries from this
      // timeline via the multi-timeline cursor.
      // Bump lockVersion so any concurrent updateState using a stale version will
      // see a null return and abort rather than overwriting the error status.
      await this.db
        .update(documentSessions)
        .set({
          status: 'error',
          errorMessage: `Timeline ${timelineId} was deleted`,
          lockVersion: sql`lock_version + 1`,
          updatedAt: new Date(),
        })
        .where(eq(documentSessions.documentGroupId, documentGroupId));
    }
  }

  private mapSession(row: typeof documentSessions.$inferSelect): DocumentSession {
    return {
      id: row.id,
      documentGroupId: row.documentGroupId,
      channelName: row.channelName,
      timelineId: row.timelineId,
      ownerId: row.ownerId,
      sourceDocument: row.sourceDocument,
      currentState: row.currentState as Record<string, unknown>,
      currentEpoch: row.currentEpoch,
      processedEpochs: (row.processedEpochs as Record<string, number>) ?? {},
      lockVersion: row.lockVersion,
      status: row.status as SessionStatus,
      errorMessage: row.errorMessage,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapLog(row: typeof sessionProcessingLog.$inferSelect): ProcessingLog {
    return {
      id: row.id,
      sessionId: row.sessionId,
      epoch: row.epoch,
      entryId: row.entryId,
      stateBefore: row.stateBefore as Record<string, unknown>,
      stateAfter: row.stateAfter as Record<string, unknown>,
      triggeredEvents: row.triggeredEvents as Record<string, unknown>[] | null,
      processedAt: row.processedAt,
    };
  }
}
