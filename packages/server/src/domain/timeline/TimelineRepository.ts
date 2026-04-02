import type { Timeline } from './Timeline.js';
import type { TimelineEntry } from './TimelineEntry.js';

export interface TimelineRepository {
  // Timeline CRUD
  create(timeline: Omit<Timeline, 'id' | 'createdAt' | 'updatedAt'>): Promise<Timeline>;
  findById(id: string): Promise<Timeline | null>;
  findByOwnerId(ownerId: string): Promise<Timeline[]>;
  update(id: string, data: Partial<Pick<Timeline, 'name' | 'description'>>): Promise<Timeline | null>;
  delete(id: string): Promise<boolean>;

  // Timeline Entries
  // CRITICAL: appendEntry must assign sequence_number atomically via MAX+1 in a serialized transaction
  appendEntry(timelineId: string, entryData: Record<string, unknown>): Promise<TimelineEntry>;
  findEntries(timelineId: string, afterSequence?: number): Promise<TimelineEntry[]>;
  findEntryById(id: string): Promise<TimelineEntry | null>;
}
