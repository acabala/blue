import { describe, it, expect, vi } from 'vitest';
import { SessionService } from '../../src/application/session/SessionService.js';
import type { SessionRepository } from '../../src/domain/session/SessionRepository.js';
import type { TimelineRepository } from '../../src/domain/timeline/TimelineRepository.js';
import type { Timeline } from '../../src/domain/timeline/Timeline.js';
import type { DocumentSession } from '../../src/domain/session/DocumentSession.js';

const TIMELINE_A = 'aaaaaaaa-0000-0000-0000-000000000001';
const TIMELINE_B = 'bbbbbbbb-0000-0000-0000-000000000002';
const OWNER_ID = '11111111-1111-1111-1111-111111111111';

function makeTimeline(id: string, ownerId = OWNER_ID): Timeline {
  return { id, ownerId, name: 'T', description: null, createdAt: new Date(), updatedAt: new Date() };
}

function makeSession(channelName: string): DocumentSession {
  return {
    id: crypto.randomUUID(),
    documentGroupId: 'group-1',
    channelName,
    timelineId: TIMELINE_A,
    ownerId: OWNER_ID,
    sourceDocument: '',
    currentState: {},
    currentEpoch: 0,
    processedEpochs: {},
    lockVersion: 0,
    status: 'initialized',
    errorMessage: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function makeTimelineRepo(overrides: Partial<TimelineRepository> = {}): TimelineRepository {
  return {
    create: vi.fn(),
    findById: vi.fn().mockResolvedValue(makeTimeline(TIMELINE_A)),
    findByOwnerId: vi.fn().mockResolvedValue([]),
    update: vi.fn(),
    delete: vi.fn(),
    appendEntry: vi.fn(),
    findEntries: vi.fn().mockResolvedValue([]),
    findEntryById: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

function makeSessionRepo(overrides: Partial<SessionRepository> = {}): SessionRepository {
  return {
    create: vi.fn().mockImplementation(async (data) => makeSession(data.channelName)),
    findById: vi.fn(),
    findByDocumentGroupId: vi.fn(),
    findByTimelineId: vi.fn(),
    updateState: vi.fn(),
    appendProcessingLog: vi.fn().mockResolvedValue({}),
    getProcessingLog: vi.fn(),
    createDocumentGroupTimelines: vi.fn().mockResolvedValue(undefined),
    invalidateSessionsForTimeline: vi.fn(),
    ...overrides,
  };
}

const SINGLE_CHANNEL_YAML = `
type: MyOS/Document Session Bootstrap
contracts:
  ownerChannel:
    type: MyOS/MyOS Timeline Channel
    timelineId: "${TIMELINE_A}"
`;

const TWO_CHANNEL_YAML = `
type: MyOS/Document Session Bootstrap
contracts:
  channelA:
    type: MyOS/MyOS Timeline Channel
    timelineId: "${TIMELINE_A}"
  channelB:
    type: MyOS/MyOS Timeline Channel
    timelineId: "${TIMELINE_B}"
`;

describe('SessionService.startSessions', () => {
  it('throws when document has no timeline channels', async () => {
    const service = new SessionService(makeSessionRepo(), makeTimelineRepo());

    await expect(
      service.startSessions('type: MyOS/Document Session Bootstrap\n'),
    ).rejects.toThrow('no MyOS Timeline Channel');
  });

  it('throws when a referenced timeline does not exist', async () => {
    const timelineRepo = makeTimelineRepo({
      findById: vi.fn().mockResolvedValue(null),
    });
    const service = new SessionService(makeSessionRepo(), timelineRepo);

    await expect(service.startSessions(SINGLE_CHANNEL_YAML)).rejects.toThrow(
      `Timeline "${TIMELINE_A}"`,
    );
  });

  it('creates one session per channel', async () => {
    const timelineRepo = makeTimelineRepo({
      findById: vi.fn()
        .mockResolvedValueOnce(makeTimeline(TIMELINE_A))
        .mockResolvedValueOnce(makeTimeline(TIMELINE_B)),
    });
    const service = new SessionService(makeSessionRepo(), timelineRepo);

    const { sessions } = await service.startSessions(TWO_CHANNEL_YAML);

    expect(sessions).toHaveLength(2);
    expect(sessions.map((s) => s.channelName)).toEqual(
      expect.arrayContaining(['channelA', 'channelB']),
    );
  });

  it('generates the same group ID for the same document YAML', async () => {
    const service = new SessionService(makeSessionRepo(), makeTimelineRepo());

    const { documentGroupId: id1 } = await service.startSessions(SINGLE_CHANNEL_YAML);
    const { documentGroupId: id2 } = await service.startSessions(SINGLE_CHANNEL_YAML);

    expect(id1).toBe(id2);
  });

  it('assigns each session to the timeline owner, not the submitter', async () => {
    const OTHER_OWNER = '99999999-9999-9999-9999-999999999999';
    const timelineRepo = makeTimelineRepo({
      findById: vi.fn().mockResolvedValue(makeTimeline(TIMELINE_A, OTHER_OWNER)),
    });
    const sessionRepo = makeSessionRepo();
    const service = new SessionService(sessionRepo, timelineRepo);

    await service.startSessions(SINGLE_CHANNEL_YAML);

    const createCall = vi.mocked(sessionRepo.create).mock.calls[0][0];
    expect(createCall.ownerId).toBe(OTHER_OWNER);
  });
});
