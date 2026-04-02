import { z } from 'zod';

export const StartSessionSchema = z.object({
  documentYaml: z.string().min(1),
});

export type StartSessionInput = z.infer<typeof StartSessionSchema>;

export const SessionStatusSchema = z.enum(['initialized', 'processing', 'idle', 'error']);

export const SessionResponseSchema = z.object({
  id: z.string().uuid(),
  documentGroupId: z.string(),
  channelName: z.string(),
  timelineId: z.string().uuid(),
  ownerId: z.string().uuid(),
  currentEpoch: z.number().int(),
  processedEpochs: z.record(z.number().int().nonnegative()),
  status: SessionStatusSchema,
  currentState: z.record(z.unknown()),
  errorMessage: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type SessionResponse = z.infer<typeof SessionResponseSchema>;

export const ProcessingLogEntrySchema = z.object({
  id: z.string().uuid(),
  sessionId: z.string().uuid(),
  epoch: z.number().int(),
  entryId: z.string().uuid().nullable(),
  stateBefore: z.record(z.unknown()),
  stateAfter: z.record(z.unknown()),
  triggeredEvents: z.array(z.record(z.unknown())).nullable(),
  processedAt: z.string().datetime(),
});

export type ProcessingLogEntry = z.infer<typeof ProcessingLogEntrySchema>;

export const SessionDetailResponseSchema = SessionResponseSchema.extend({
  processingLog: z.array(ProcessingLogEntrySchema),
});

export type SessionDetailResponse = z.infer<typeof SessionDetailResponseSchema>;
