import { eq, asc, and } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { SessionRepository } from '../../../domain/session/SessionRepository.js';
import type { DocumentSession, SessionStatus } from '../../../domain/session/DocumentSession.js';
import type { ProcessingLog } from '../../../domain/session/ProcessingLog.js';
import { documentSessions, sessionProcessingLog } from '../drizzle/schema.js';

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
    return rows.map(this.mapSession);
  }

  async findByTimelineId(timelineId: string): Promise<DocumentSession[]> {
    const rows = await this.db
      .select()
      .from(documentSessions)
      .where(
        and(
          eq(documentSessions.timelineId, timelineId),
          // Don't try to process sessions that are already broken
          // status != 'error' - handled in processing service
        ),
      );
    return rows.map(this.mapSession);
  }

  async updateState(
    id: string,
    currentEpoch: number,
    currentState: Record<string, unknown>,
    status: DocumentSession['status'],
    expectedLockVersion: number,
    errorMessage?: string | null,
  ): Promise<DocumentSession | null> {
    const [row] = await this.db
      .update(documentSessions)
      .set({
        currentEpoch,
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
    return rows.map(this.mapLog);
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
