import { z } from 'zod';

export const CreateTimelineSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().optional(),
});

export const UpdateTimelineSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().optional(),
});

export type CreateTimelineInput = z.infer<typeof CreateTimelineSchema>;
export type UpdateTimelineInput = z.infer<typeof UpdateTimelineSchema>;

export const TimelineResponseSchema = z.object({
  id: z.string().uuid(),
  ownerId: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type TimelineResponse = z.infer<typeof TimelineResponseSchema>;

export const CreateTimelineEntrySchema = z.object({
  // Entry provided as Blue Document YAML string (e.g. "type: MyOS/MyOS Timeline Entry\n...")
  entryYaml: z.string().min(1),
});

export type CreateTimelineEntryInput = z.infer<typeof CreateTimelineEntrySchema>;

export const TimelineEntryResponseSchema = z.object({
  id: z.string().uuid(),
  timelineId: z.string().uuid(),
  sequenceNumber: z.number().int().positive(),
  entryData: z.record(z.unknown()),
  createdAt: z.string().datetime(),
});

export type TimelineEntryResponse = z.infer<typeof TimelineEntryResponseSchema>;
