export interface ProcessingLog {
  id: string;
  sessionId: string;
  /** Epoch 0 = initialization, N = sequence_number of the processed entry */
  epoch: number;
  /** null for epoch 0 (initialization) */
  entryId: string | null;
  stateBefore: Record<string, unknown>;
  stateAfter: Record<string, unknown>;
  triggeredEvents: Record<string, unknown>[] | null;
  processedAt: Date;
}
