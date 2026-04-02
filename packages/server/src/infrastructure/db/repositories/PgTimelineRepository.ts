import { eq, and, gt, asc, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { TimelineRepository } from '../../../domain/timeline/TimelineRepository.js';
import type { Timeline } from '../../../domain/timeline/Timeline.js';
import type { TimelineEntry } from '../../../domain/timeline/TimelineEntry.js';
import { timelines, timelineEntries } from '../drizzle/schema.js';

export class PgTimelineRepository implements TimelineRepository {
  constructor(private db: NodePgDatabase) {}

  async create(data: Omit<Timeline, 'id' | 'createdAt' | 'updatedAt'>): Promise<Timeline> {
    const [row] = await this.db
      .insert(timelines)
      .values({
        ownerId: data.ownerId,
        name: data.name,
        description: data.description,
      })
      .returning();
    return this.mapTimeline(row);
  }

  async findById(id: string): Promise<Timeline | null> {
    const [row] = await this.db
      .select()
      .from(timelines)
      .where(eq(timelines.id, id))
      .limit(1);
    return row ? this.mapTimeline(row) : null;
  }

  async findByOwnerId(ownerId: string): Promise<Timeline[]> {
    const rows = await this.db
      .select()
      .from(timelines)
      .where(eq(timelines.ownerId, ownerId));
    return rows.map(this.mapTimeline);
  }

  async update(id: string, data: Partial<Pick<Timeline, 'name' | 'description'>>): Promise<Timeline | null> {
    const [row] = await this.db
      .update(timelines)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(timelines.id, id))
      .returning();
    return row ? this.mapTimeline(row) : null;
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.db
      .delete(timelines)
      .where(eq(timelines.id, id))
      .returning({ id: timelines.id });
    return result.length > 0;
  }

  /**
   * CRITICAL: Assigns gapless sequence_number atomically.
   * Locks the parent timeline row (FOR UPDATE) to serialize concurrent inserts,
   * then computes MAX(sequence_number) + 1. This guarantees no gaps and no
   * duplicate sequence numbers even under concurrent writes.
   */
  async appendEntry(timelineId: string, entryData: Record<string, unknown>): Promise<TimelineEntry> {
    const result = await this.db.execute(sql`
      WITH locked_timeline AS (
        SELECT id FROM timelines WHERE id = ${timelineId} FOR UPDATE
      )
      INSERT INTO timeline_entries (timeline_id, sequence_number, entry_data)
      SELECT
        ${timelineId},
        COALESCE(MAX(te.sequence_number), 0) + 1,
        ${JSON.stringify(entryData)}::jsonb
      FROM locked_timeline lt
      LEFT JOIN timeline_entries te ON te.timeline_id = lt.id
      RETURNING id, timeline_id, sequence_number, entry_data, blue_id, created_at
    `);

    const row = result.rows[0] as any;
    return {
      id: row.id,
      timelineId: row.timeline_id,
      sequenceNumber: Number(row.sequence_number),
      entryData: row.entry_data as Record<string, unknown>,
      blueId: row.blue_id,
      createdAt: new Date(row.created_at),
    };
  }

  async findEntries(timelineId: string, afterSequence?: number): Promise<TimelineEntry[]> {
    let query = this.db
      .select()
      .from(timelineEntries)
      .where(
        afterSequence !== undefined
          ? and(
              eq(timelineEntries.timelineId, timelineId),
              gt(timelineEntries.sequenceNumber, afterSequence),
            )
          : eq(timelineEntries.timelineId, timelineId),
      )
      .orderBy(asc(timelineEntries.sequenceNumber));

    const rows = await query;
    return rows.map(this.mapEntry);
  }

  async findEntryById(id: string): Promise<TimelineEntry | null> {
    const [row] = await this.db
      .select()
      .from(timelineEntries)
      .where(eq(timelineEntries.id, id))
      .limit(1);
    return row ? this.mapEntry(row) : null;
  }

  private mapTimeline(row: typeof timelines.$inferSelect): Timeline {
    return {
      id: row.id,
      ownerId: row.ownerId,
      name: row.name,
      description: row.description,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapEntry(row: typeof timelineEntries.$inferSelect): TimelineEntry {
    return {
      id: row.id,
      timelineId: row.timelineId,
      sequenceNumber: row.sequenceNumber,
      entryData: row.entryData as Record<string, unknown>,
      blueId: row.blueId,
      createdAt: row.createdAt,
    };
  }
}
