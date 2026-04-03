export type SessionStatus = 'initialized' | 'processing' | 'idle' | 'error';

export interface DocumentSession {
  id: string;
  documentGroupId: string;
  channelName: string;
  timelineId: string | null; // null after the timeline is deleted
  ownerId: string;
  sourceDocument: string;
  currentState: Record<string, unknown>;
  currentEpoch: number; // total entries processed (step counter)
  processedEpochs: Record<string, number>; // { timelineId: lastProcessedSeqNum }
  lockVersion: number;
  status: SessionStatus;
  errorMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}
