export type SessionStatus = 'initialized' | 'processing' | 'idle' | 'error';

export interface DocumentSession {
  id: string;
  documentGroupId: string;
  channelName: string;
  /** The timeline this session's channel references. Nullable: set to null when timeline is deleted. */
  timelineId: string | null;
  ownerId: string;
  sourceDocument: string;
  currentState: Record<string, unknown>;
  /** Step counter: total number of entries processed across all timelines */
  currentEpoch: number;
  /** Per-timeline cursor: { timelineId: lastProcessedSequenceNumber } */
  processedEpochs: Record<string, number>;
  lockVersion: number;
  status: SessionStatus;
  errorMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}
