import type { DocumentSession } from './DocumentSession.js';
import type { ProcessingLog } from './ProcessingLog.js';

export interface SessionRepository {
  create(session: Omit<DocumentSession, 'id' | 'createdAt' | 'updatedAt'>): Promise<DocumentSession>;
  findById(id: string): Promise<DocumentSession | null>;
  findByDocumentGroupId(documentGroupId: string): Promise<DocumentSession[]>;
  findByTimelineId(timelineId: string): Promise<DocumentSession[]>;

  updateState(
    id: string,
    currentEpoch: number,
    processedEpochs: Record<string, number>,
    currentState: Record<string, unknown>,
    status: DocumentSession['status'],
    expectedLockVersion: number,
    errorMessage?: string | null,
  ): Promise<DocumentSession | null>;

  appendProcessingLog(log: Omit<ProcessingLog, 'id' | 'processedAt'>): Promise<ProcessingLog>;
  getProcessingLog(sessionId: string): Promise<ProcessingLog[]>;

  /** Insert document_group_timelines rows for a newly started session group */
  createDocumentGroupTimelines(
    documentGroupId: string,
    timelines: { timelineId: string; channelName: string }[],
  ): Promise<void>;

  /** Set status=error on all sessions in groups that reference the deleted timeline */
  invalidateSessionsForTimeline(timelineId: string): Promise<void>;
}
