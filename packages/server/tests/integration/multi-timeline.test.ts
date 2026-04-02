import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  setupTestDatabase,
  teardownTestDatabase,
  cleanTables,
  createTimeline,
  makeDocumentYaml,
  makeEntryYaml,
  TEST_USER_ID,
  TEST_USER_B_ID,
  db,
} from './setup.js';
import { PgTimelineRepository } from '../../src/infrastructure/db/repositories/PgTimelineRepository.js';
import { PgSessionRepository } from '../../src/infrastructure/db/repositories/PgSessionRepository.js';
import { TimelineService } from '../../src/application/timeline/TimelineService.js';
import { SessionService } from '../../src/application/session/SessionService.js';
import { ProcessingService } from '../../src/application/session/ProcessingService.js';
import { blue } from '../../src/infrastructure/blue/BlueContext.js';
import { serializeNode } from '../../src/infrastructure/blue/DocumentStateSerializer.js';

function buildServices() {
  const timelineRepo = new PgTimelineRepository(db);
  const sessionRepo = new PgSessionRepository(db);
  const processingService = new ProcessingService(db);
  const timelineService = new TimelineService(timelineRepo, processingService, sessionRepo);
  const sessionService = new SessionService(sessionRepo, timelineRepo);
  return { timelineService, sessionService, processingService, timelineRepo, sessionRepo };
}

beforeAll(setupTestDatabase);
afterAll(teardownTestDatabase);
beforeEach(cleanTables);

describe('Multi-Timeline Document Session Processing', () => {

  // ── 1. Cross-user session creation ─────────────────────────────────────────

  it('sessions are owned by the timeline owner, not the submitter', async () => {
    const { sessionService } = buildServices();
    const t1 = await createTimeline('T1-UserA', TEST_USER_ID);
    const t2 = await createTimeline('T2-UserB', TEST_USER_B_ID);

    const yaml = makeDocumentYaml({ channelA: t1, channelB: t2 });
    const { sessions } = await sessionService.startSessions(yaml);

    expect(sessions).toHaveLength(2);

    const sessionA = sessions.find((s) => s.channelName === 'channelA')!;
    const sessionB = sessions.find((s) => s.channelName === 'channelB')!;

    expect(sessionA.ownerId).toBe(TEST_USER_ID);
    expect(sessionB.ownerId).toBe(TEST_USER_B_ID);
  });

  // ── 2. Multi-timeline convergence ──────────────────────────────────────────

  it('both sessions converge to identical state after entries on both timelines', async () => {
    const { timelineService, sessionService } = buildServices();
    const t1 = await createTimeline('T1-UserA', TEST_USER_ID);
    const t2 = await createTimeline('T2-UserB', TEST_USER_B_ID);

    const yaml = makeDocumentYaml({ channelA: t1, channelB: t2 });
    const { sessions } = await sessionService.startSessions(yaml);
    const sessionA = sessions.find((s) => s.channelName === 'channelA')!;
    const sessionB = sessions.find((s) => s.channelName === 'channelB')!;

    // Alternate entries across both timelines
    await timelineService.addEntry(t1, TEST_USER_ID, serializeNode(blue.yamlToNode(makeEntryYaml('t1-e1'))));
    await timelineService.addEntry(t2, TEST_USER_B_ID, serializeNode(blue.yamlToNode(makeEntryYaml('t2-e1'))));
    await timelineService.addEntry(t1, TEST_USER_ID, serializeNode(blue.yamlToNode(makeEntryYaml('t1-e2'))));

    const detailA = await sessionService.getSessionWithHistory(sessionA.id);
    const detailB = await sessionService.getSessionWithHistory(sessionB.id);

    // Both processed 3 entries (step 3)
    expect(detailA!.currentEpoch).toBe(3);
    expect(detailB!.currentEpoch).toBe(3);

    // Core guarantee: identical final states
    expect(detailA!.currentState).toEqual(detailB!.currentState);

    // Both have same number of log entries: epoch 0 (init) + 3 steps = 4
    expect(detailA!.processingLog).toHaveLength(4);
    expect(detailB!.processingLog).toHaveLength(4);
  });

  // ── 3. Cross-timeline trigger fan-out ──────────────────────────────────────

  it('writing to T2 also advances sessions whose own channel is T1', async () => {
    const { timelineService, sessionService } = buildServices();
    const t1 = await createTimeline('T1-UserA', TEST_USER_ID);
    const t2 = await createTimeline('T2-UserB', TEST_USER_B_ID);

    const yaml = makeDocumentYaml({ channelA: t1, channelB: t2 });
    const { sessions } = await sessionService.startSessions(yaml);
    const sessionA = sessions.find((s) => s.channelName === 'channelA')!;

    // Write entry to T2 only — session A (owned by User A, channel T1) must also advance
    await timelineService.addEntry(t2, TEST_USER_B_ID, serializeNode(blue.yamlToNode(makeEntryYaml('t2-e1'))));

    const updatedA = await sessionService.getSession(sessionA.id);
    expect(updatedA!.currentEpoch).toBe(1); // session A processed the T2 entry
  });

  // ── 4. Concurrent writes — no race conditions ────────────────────────────────

  it('10 concurrent entries produce correct step count with no duplicate log rows', async () => {
    const { sessionService } = buildServices();
    const timelineRepo = new PgTimelineRepository(db);
    const processingService = new ProcessingService(db);

    const t1 = await createTimeline('T1-UserA', TEST_USER_ID);
    const t2 = await createTimeline('T2-UserB', TEST_USER_B_ID);

    const yaml = makeDocumentYaml({ channelA: t1, channelB: t2 });
    const { sessions } = await sessionService.startSessions(yaml);
    const sessionA = sessions.find((s) => s.channelName === 'channelA')!;
    const sessionB = sessions.find((s) => s.channelName === 'channelB')!;

    // Write 5 entries to each timeline concurrently (bypass service so trigger isn't called)
    await Promise.all([
      ...Array.from({ length: 5 }, (_, i) =>
        timelineRepo.appendEntry(t1, serializeNode(blue.yamlToNode(makeEntryYaml(`t1-e${i + 1}`))))),
      ...Array.from({ length: 5 }, (_, i) =>
        timelineRepo.appendEntry(t2, serializeNode(blue.yamlToNode(makeEntryYaml(`t2-e${i + 1}`))))),
    ]);

    // Now trigger processing for both sessions concurrently
    await Promise.all([
      processingService.processSession(sessionA.id),
      processingService.processSession(sessionA.id),
      processingService.processSession(sessionB.id),
      processingService.processSession(sessionB.id),
    ]);

    const detailA = await sessionService.getSessionWithHistory(sessionA.id);
    const detailB = await sessionService.getSessionWithHistory(sessionB.id);

    // Exactly 10 entries processed (step 10), no double-apply
    expect(detailA!.currentEpoch).toBe(10);
    expect(detailB!.currentEpoch).toBe(10);

    // Log: epoch 0 (init) + 10 steps = 11 total, no duplicates
    expect(detailA!.processingLog).toHaveLength(11);
    expect(detailB!.processingLog).toHaveLength(11);

    // Both sessions converged to the same state
    expect(detailA!.currentState).toEqual(detailB!.currentState);
  });

  // ── 5. Timeline deletion → session error ────────────────────────────────────

  it('deleting a timeline transitions all sessions in the group to error status', async () => {
    const { timelineService, sessionService } = buildServices();
    const t1 = await createTimeline('T1-UserA', TEST_USER_ID);
    const t2 = await createTimeline('T2-UserB', TEST_USER_B_ID);

    const yaml = makeDocumentYaml({ channelA: t1, channelB: t2 });
    const { sessions } = await sessionService.startSessions(yaml);

    // Delete T2
    await timelineService.deleteTimeline(t2, TEST_USER_B_ID);

    const sessionA = await sessionService.getSession(sessions.find((s) => s.channelName === 'channelA')!.id);
    const sessionB = await sessionService.getSession(sessions.find((s) => s.channelName === 'channelB')!.id);

    expect(sessionA!.status).toBe('error');
    expect(sessionB!.status).toBe('error');
    expect(sessionA!.errorMessage).toContain(t2);
    expect(sessionB!.errorMessage).toContain(t2);
  });

  // ── 6. Epoch idempotency with multi-timeline ──────────────────────────────

  it('processSession is idempotent when called multiple times with no new entries', async () => {
    const { timelineService, sessionService, processingService } = buildServices();
    const t1 = await createTimeline('T1', TEST_USER_ID);
    const t2 = await createTimeline('T2', TEST_USER_B_ID);

    const yaml = makeDocumentYaml({ channelA: t1, channelB: t2 });
    const { sessions } = await sessionService.startSessions(yaml);
    const sessionA = sessions.find((s) => s.channelName === 'channelA')!;

    await timelineService.addEntry(t1, TEST_USER_ID, serializeNode(blue.yamlToNode(makeEntryYaml('e1'))));

    const afterOne = await sessionService.getSession(sessionA.id);
    expect(afterOne!.currentEpoch).toBe(1);

    // Call again — no new entries
    await processingService.processSession(sessionA.id);
    await processingService.processSession(sessionA.id);

    const afterExtra = await sessionService.getSession(sessionA.id);
    expect(afterExtra!.currentEpoch).toBe(1);
    expect(afterExtra!.lockVersion).toBe(afterOne!.lockVersion); // no additional update
    expect(afterExtra!.currentState).toEqual(afterOne!.currentState);
  });
});
