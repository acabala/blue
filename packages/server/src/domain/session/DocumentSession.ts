export type SessionStatus = 'initialized' | 'processing' | 'idle' | 'error';

export interface DocumentSession {
  id: string;
  /** Shared across all sessions created from the same Blue Document */
  documentGroupId: string;
  /** The channel name within the document this session is bound to */
  channelName: string;
  /** The timeline this session's channel references */
  timelineId: string;
  /** Account that owns the timeline/channel */
  ownerId: string;
  /** Original Blue Document YAML (immutable) */
  sourceDocument: string;
  /** Current processed document state as plain JSON */
  currentState: Record<string, unknown>;
  /** Epoch 0 = initialized, N = processed N timeline entries */
  currentEpoch: number;
  /** Optimistic lock version - incremented on every state update */
  lockVersion: number;
  status: SessionStatus;
  errorMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}
