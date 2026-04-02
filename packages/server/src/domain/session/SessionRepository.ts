import type { DocumentSession } from './DocumentSession.js';
import type { ProcessingLog } from './ProcessingLog.js';

export interface SessionRepository {
  create(session: Omit<DocumentSession, 'id' | 'createdAt' | 'updatedAt'>): Promise<DocumentSession>;
  findById(id: string): Promise<DocumentSession | null>;
  findByDocumentGroupId(documentGroupId: string): Promise<DocumentSession[]>;
  findByTimelineId(timelineId: string): Promise<DocumentSession[]>;

  /**
   * Atomically update session state.
   * MUST use optimistic locking: only updates if lockVersion matches.
   * Returns null if session not found or version mismatch.
   */
  updateState(
    id: string,
    currentEpoch: number,
    currentState: Record<string, unknown>,
    status: DocumentSession['status'],
    expectedLockVersion: number,
    errorMessage?: string | null,
  ): Promise<DocumentSession | null>;

  /** Append an entry to the processing audit log */
  appendProcessingLog(log: Omit<ProcessingLog, 'id' | 'processedAt'>): Promise<ProcessingLog>;

  /** Get full processing history for a session, ordered by epoch */
  getProcessingLog(sessionId: string): Promise<ProcessingLog[]>;
}
