import { describe, it, expect, vi } from 'vitest';
import { TimelineService } from '../../src/application/timeline/TimelineService.js';
import type { TimelineRepository } from '../../src/domain/timeline/TimelineRepository.js';
import type { SessionRepository } from '../../src/domain/session/SessionRepository.js';
import type { Timeline } from '../../src/domain/timeline/Timeline.js';

const OWNER_ID = '11111111-1111-1111-1111-111111111111';
const OTHER_ID = '22222222-2222-2222-2222-222222222222';
const TIMELINE_ID = 'aaaaaaaa-0000-0000-0000-000000000001';

const TEST_TIMELINE: Timeline = {
  id: TIMELINE_ID,
  ownerId: OWNER_ID,
  name: 'My Timeline',
  description: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function makeTimelineRepo(overrides: Partial<TimelineRepository> = {}): TimelineRepository {
  return {
    create: vi.fn(),
    findById: vi.fn().mockResolvedValue(TEST_TIMELINE),
    findByOwnerId: vi.fn().mockResolvedValue([]),
    update: vi.fn(),
    delete: vi.fn().mockResolvedValue(true),
    appendEntry: vi.fn(),
    findEntries: vi.fn().mockResolvedValue([]),
    findEntryById: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

function makeSessionRepo(overrides: Partial<SessionRepository> = {}): SessionRepository {
  return {
    create: vi.fn(),
    findById: vi.fn(),
    findByDocumentGroupId: vi.fn(),
    findByTimelineId: vi.fn(),
    updateState: vi.fn(),
    appendProcessingLog: vi.fn(),
    getProcessingLog: vi.fn(),
    createDocumentGroupTimelines: vi.fn(),
    invalidateSessionsForTimeline: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('TimelineService.addEntry', () => {
  it('returns null when timeline does not exist', async () => {
    const repo = makeTimelineRepo({ findById: vi.fn().mockResolvedValue(null) });
    const service = new TimelineService(repo);

    const result = await service.addEntry(TIMELINE_ID, OWNER_ID, {});

    expect(result).toBeNull();
  });

  it('returns null when user does not own the timeline', async () => {
    const service = new TimelineService(makeTimelineRepo());

    const result = await service.addEntry(TIMELINE_ID, OTHER_ID, {});

    expect(result).toBeNull();
  });
});

describe('TimelineService.deleteTimeline', () => {
  it('returns false when timeline does not exist', async () => {
    const repo = makeTimelineRepo({ findById: vi.fn().mockResolvedValue(null) });
    const service = new TimelineService(repo);

    const result = await service.deleteTimeline(TIMELINE_ID, OWNER_ID);

    expect(result).toBe(false);
  });

  it('returns false when user does not own the timeline', async () => {
    const service = new TimelineService(makeTimelineRepo());

    const result = await service.deleteTimeline(TIMELINE_ID, OTHER_ID);

    expect(result).toBe(false);
  });

  it('invalidates sessions before deleting', async () => {
    const timelineRepo = makeTimelineRepo();
    const sessionRepo = makeSessionRepo();
    const service = new TimelineService(timelineRepo, undefined, sessionRepo);

    await service.deleteTimeline(TIMELINE_ID, OWNER_ID);

    expect(sessionRepo.invalidateSessionsForTimeline).toHaveBeenCalledWith(TIMELINE_ID);
    expect(timelineRepo.delete).toHaveBeenCalledWith(TIMELINE_ID);
    // invalidation must happen before deletion
    const invalidateOrder = vi.mocked(sessionRepo.invalidateSessionsForTimeline).mock.invocationCallOrder[0];
    const deleteOrder = vi.mocked(timelineRepo.delete).mock.invocationCallOrder[0];
    expect(invalidateOrder).toBeLessThan(deleteOrder);
  });
});

describe('TimelineService.updateTimeline', () => {
  it('returns null when user does not own the timeline', async () => {
    const service = new TimelineService(makeTimelineRepo());

    const result = await service.updateTimeline(TIMELINE_ID, OTHER_ID, { name: 'New Name' });

    expect(result).toBeNull();
  });
});
