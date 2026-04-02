import type { TimelineRepository } from '../../domain/timeline/TimelineRepository.js';
import type { Timeline } from '../../domain/timeline/Timeline.js';
import type { TimelineEntry } from '../../domain/timeline/TimelineEntry.js';
import type { ProcessingService } from '../session/ProcessingService.js';

export class TimelineService {
  constructor(
    private timelineRepo: TimelineRepository,
    private processingService?: ProcessingService,
  ) {}

  async createTimeline(ownerId: string, name: string, description?: string): Promise<Timeline> {
    return this.timelineRepo.create({ ownerId, name, description: description ?? null });
  }

  async getTimeline(id: string): Promise<Timeline | null> {
    return this.timelineRepo.findById(id);
  }

  async getUserTimelines(ownerId: string): Promise<Timeline[]> {
    return this.timelineRepo.findByOwnerId(ownerId);
  }

  async updateTimeline(
    id: string,
    ownerId: string,
    data: { name?: string; description?: string },
  ): Promise<Timeline | null> {
    const timeline = await this.timelineRepo.findById(id);
    if (!timeline || timeline.ownerId !== ownerId) return null;
    return this.timelineRepo.update(id, data);
  }

  async deleteTimeline(id: string, ownerId: string): Promise<boolean> {
    const timeline = await this.timelineRepo.findById(id);
    if (!timeline || timeline.ownerId !== ownerId) return false;
    return this.timelineRepo.delete(id);
  }

  async addEntry(timelineId: string, ownerId: string, entryData: Record<string, unknown>): Promise<TimelineEntry | null> {
    const timeline = await this.timelineRepo.findById(timelineId);
    if (!timeline || timeline.ownerId !== ownerId) return null;
    const entry = await this.timelineRepo.appendEntry(timelineId, entryData);
    // Synchronously process all sessions bound to this timeline.
    // Production: replace with SQS FIFO message (MessageGroupId = sessionId).
    await this.processingService?.processSessionsForTimeline(timelineId);
    return entry;
  }

  async getEntries(timelineId: string, afterSequence?: number): Promise<TimelineEntry[]> {
    return this.timelineRepo.findEntries(timelineId, afterSequence);
  }
}
