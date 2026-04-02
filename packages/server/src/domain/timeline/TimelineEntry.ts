export interface TimelineEntry {
  id: string;
  timelineId: string;
  sequenceNumber: number;
  entryData: Record<string, unknown>;
  blueId: string | null;
  createdAt: Date;
}
