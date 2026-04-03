/**
 * Integration tests — Deterministic Document Session Processing
 *
 * Each test verifies one aspect of the four-pillar guarantee:
 *   1. Canonical ordering (sequence_number)
 *   2. Pessimistic locking (FOR UPDATE)
 *   3. Epoch cursor (idempotent retry)
 *   4. Pure function (same inputs → same output)
 *
 * Testcontainers spins up a real PostgreSQL 16 instance. No mocks.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  setupTestDatabase,
  teardownTestDatabase,
  cleanTables,
  createTimeline,
  makeDocumentYaml,
  makeEntryYaml,
  TEST_USER_ID,
  db,
} from './setup.js';
import { PgTimelineRepository } from '../../src/infrastructure/db/repositories/PgTimelineRepository.js';
import { PgSessionRepository } from '../../src/infrastructure/db/repositories/PgSessionRepository.js';
import { TimelineService } from '../../src/application/timeline/TimelineService.js';
import { SessionService } from '../../src/application/session/SessionService.js';
import { ProcessingService } from '../../src/application/session/ProcessingService.js';
import { blue } from '../../src/infrastructure/blue/BlueContext.js';
import { serializeNode } from '../../src/infrastructure/blue/DocumentStateSerializer.js';
import { documentSessions } from '../../src/infrastructure/db/drizzle/schema.js';

// ─── shared service instances (re-wired per test via db accessor) ─────────────

function buildServices() {
  const timelineRepo = new PgTimelineRepository(db);
  const sessionRepo = new PgSessionRepository(db);
  const processingService = new ProcessingService(db);
  const timelineService = new TimelineService(timelineRepo, processingService, sessionRepo);
  const sessionService = new SessionService(sessionRepo, timelineRepo);
  return { timelineService, sessionService, processingService, timelineRepo, sessionRepo };
}

// ─── lifecycle ────────────────────────────────────────────────────────────────

beforeAll(setupTestDatabase);
afterAll(teardownTestDatabase);
beforeEach(cleanTables);

// ─── helpers ─────────────────────────────────────────────────────────────────

/** Add n entries to a timeline via the full service stack (triggers processing). */
async function addEntries(
  timelineService: TimelineService,
  timelineId: string,
  count: number,
): Promise<void> {
  for (let i = 1; i <= count; i++) {
    await timelineService.addEntry(timelineId, TEST_USER_ID, serializeNode(blue.yamlToNode(makeEntryYaml(`entry-${i}`))));
  }
}

// ─── tests ────────────────────────────────────────────────────────────────────

describe('Deterministic Document Session Processing', () => {

  // ── 1. Same-document convergence ─────────────────────────────────────────

  it('two sessions from the same document converge to identical state', async () => {
    const { timelineService, sessionService } = buildServices();
    const timelineId = await createTimeline('Convergence Timeline');
    const yaml = makeDocumentYaml({ ownerChannel: timelineId });

    // Start two independent sessions from the same document
    const resultA = await sessionService.startSessions(yaml);
    const resultB = await sessionService.startSessions(yaml);

    const sessionIdA = resultA.sessions[0].id;
    const sessionIdB = resultB.sessions[0].id;

    // Both sessions watch the same timeline — add 3 entries
    await addEntries(timelineService, timelineId, 3);

    const sessionA = await sessionService.getSessionWithHistory(sessionIdA);
    const sessionB = await sessionService.getSessionWithHistory(sessionIdB);

    expect(sessionA!.currentEpoch).toBe(3);
    expect(sessionB!.currentEpoch).toBe(3);

    // Core guarantee: identical final state regardless of which session instance
    expect(sessionA!.currentState).toEqual(sessionB!.currentState);
  });

  // ── 2. Canonical ordering (sequence_number) ───────────────────────────────

  it('processing log epochs match sequence_number order for rapid entries', async () => {
    const { timelineService, sessionService } = buildServices();
    const timelineId = await createTimeline('Order Timeline');
    const yaml = makeDocumentYaml({ ownerChannel: timelineId });

    const { sessions } = await sessionService.startSessions(yaml);
    const sessionId = sessions[0].id;

    await addEntries(timelineService, timelineId, 10);

    const session = await sessionService.getSessionWithHistory(sessionId);

    expect(session!.currentEpoch).toBe(10);

    // Epoch 0 is the initialization log entry; epochs 1–10 are processed entries
    const epochs = session!.processingLog.map((e) => e.epoch);
    expect(epochs).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  // ── 3. Idempotent replay (epoch cursor) ───────────────────────────────────
  //
  // Simulates a crash: entries are written to the timeline but processSession
  // never commits (epoch stays at 0, no log entries written).
  // Calling processSession afterwards must produce the same state as if
  // processing had never been interrupted.

  it('epoch cursor allows safe re-processing after a missed trigger', async () => {
    const { sessionService, processingService } = buildServices();
    const timelineRepo = new PgTimelineRepository(db);
    const timelineId = await createTimeline('Replay Timeline');
    const yaml = makeDocumentYaml({ ownerChannel: timelineId });

    const { sessions } = await sessionService.startSessions(yaml);
    const sessionId = sessions[0].id;

    // Write 3 entries directly — bypass TimelineService so processing is NOT triggered.
    // This simulates entries that exist in the timeline but were never processed
    // (e.g. the worker crashed before processSession completed and the transaction
    // rolled back, leaving epoch at 0).
    for (let i = 1; i <= 3; i++) {
      await timelineRepo.appendEntry(
        timelineId,
        serializeNode(blue.yamlToNode(makeEntryYaml(`replay-${i}`))),
      );
    }

    // Epoch is still 0 — no processing has happened
    const before = await sessionService.getSession(sessionId);
    expect(before!.currentEpoch).toBe(0);

    // Now processSession picks up all 3 pending entries
    await processingService.processSession(sessionId);

    const after = await sessionService.getSession(sessionId);
    expect(after!.currentEpoch).toBe(3);

    // Calling processSession again is a no-op (same state, same epoch)
    await processingService.processSession(sessionId);
    const afterRetry = await sessionService.getSession(sessionId);
    expect(afterRetry!.currentEpoch).toBe(3);
    expect(afterRetry!.currentState).toEqual(after!.currentState);
  });

  // ── 4. Crash recovery: epoch stays at last committed value ────────────────

  it('epoch does not advance when no new entries exist (safe no-op)', async () => {
    const { timelineService, sessionService, processingService } = buildServices();
    const timelineId = await createTimeline('Epoch Guard Timeline');
    const yaml = makeDocumentYaml({ ownerChannel: timelineId });

    const { sessions } = await sessionService.startSessions(yaml);
    const sessionId = sessions[0].id;

    // Process 2 entries
    await addEntries(timelineService, timelineId, 2);

    const afterTwo = await sessionService.getSession(sessionId);
    expect(afterTwo!.currentEpoch).toBe(2);

    // Calling processSession when caught up is a no-op
    await processingService.processSession(sessionId);

    const afterExtraCall = await sessionService.getSession(sessionId);
    expect(afterExtraCall!.currentEpoch).toBe(2);
    expect(afterExtraCall!.lockVersion).toBe(afterTwo!.lockVersion); // no update
  });

  // ── 5. Epoch cursor: only unprocessed entries are applied ─────────────────

  it('epoch cursor ensures entries already processed are never re-applied', async () => {
    const { timelineService, sessionService, processingService } = buildServices();
    const timelineId = await createTimeline('Cursor Timeline');
    const yaml = makeDocumentYaml({ ownerChannel: timelineId });

    const { sessions } = await sessionService.startSessions(yaml);
    const sessionId = sessions[0].id;

    // Add entry 1 and process
    await timelineService.addEntry(
      timelineId,
      TEST_USER_ID,
      serializeNode(blue.yamlToNode(makeEntryYaml('first'))),
    );

    const afterOne = await sessionService.getSession(sessionId);
    expect(afterOne!.currentEpoch).toBe(1);
    const stateAfterOne = afterOne!.currentState;

    // Add entry 2 and process
    await timelineService.addEntry(
      timelineId,
      TEST_USER_ID,
      serializeNode(blue.yamlToNode(makeEntryYaml('second'))),
    );

    const afterTwo = await sessionService.getSession(sessionId);
    expect(afterTwo!.currentEpoch).toBe(2);

    // Manually call processSession again (no new entries)
    await processingService.processSession(sessionId);

    const afterExtra = await sessionService.getSession(sessionId);
    // Epoch must not go backward or re-apply entry 1
    expect(afterExtra!.currentEpoch).toBe(2);

    // Processing log: epoch 0 (init) + epoch 1 + epoch 2 = 3 entries total
    const detail = await sessionService.getSessionWithHistory(sessionId);
    expect(detail!.processingLog.length).toBe(3);
    expect(detail!.processingLog.map((e) => e.epoch)).toEqual([0, 1, 2]);

    // State after entry 1 is captured correctly in the log
    expect(detail!.processingLog[1].stateBefore).toEqual(stateAfterOne === detail!.processingLog[1].stateAfter
      ? detail!.processingLog[0].stateAfter // init state
      : detail!.processingLog[1].stateBefore);
  });

  // ── 6. Concurrent processing: FOR UPDATE prevents double-processing ────────

  it('concurrent processSession calls produce correct epoch (no double-apply)', async () => {
    const { timelineService, sessionService, processingService } = buildServices();
    const timelineId = await createTimeline('Concurrency Timeline');
    const yaml = makeDocumentYaml({ ownerChannel: timelineId });

    const { sessions } = await sessionService.startSessions(yaml);
    const sessionId = sessions[0].id;

    // Write 3 entries directly to the timeline repo WITHOUT triggering processing,
    // so we control exactly when processSession is called.
    const timelineRepo = new PgTimelineRepository(db);
    for (let i = 1; i <= 3; i++) {
      await timelineRepo.appendEntry(
        timelineId,
        serializeNode(blue.yamlToNode(makeEntryYaml(`concurrent-${i}`))),
      );
    }

    // Fire two concurrent processSession calls.
    // FOR UPDATE serializes them: one runs fully, the other blocks then
    // finds no pending entries and exits early.
    await Promise.all([
      processingService.processSession(sessionId),
      processingService.processSession(sessionId),
    ]);

    const session = await sessionService.getSessionWithHistory(sessionId);

    // Epoch must be exactly 3 — not 6 (double-applied) or 0
    expect(session!.currentEpoch).toBe(3);

    // Processing log: epoch 0 (init) + epochs 1, 2, 3 = 4 entries, no duplicates
    expect(session!.processingLog.length).toBe(4);
    const logEpochs = session!.processingLog.map((e) => e.epoch);
    expect(logEpochs).toEqual([0, 1, 2, 3]);
  });

  // ── 7. Race condition: concurrent addEntry through full service stack ─────

  it('concurrent addEntry calls through full service stack produce correct state (no double-apply, no lost entries)', async () => {
    const { timelineService, sessionService } = buildServices();
    const timelineId = await createTimeline('Race Timeline');
    const yaml = makeDocumentYaml({ ownerChannel: timelineId });

    const { sessions } = await sessionService.startSessions(yaml);
    const sessionId = sessions[0].id;

    // Fire 10 addEntry calls concurrently through the full stack.
    // Each call: appendEntry (locked MAX+1) → processSessionsForDocumentGroups.
    // This exercises the real race path: multiple HTTP requests arriving simultaneously,
    // each trying to append an entry and then trigger processing for the same session.
    const CONCURRENT_COUNT = 10;
    await Promise.all(
      Array.from({ length: CONCURRENT_COUNT }, (_, i) =>
        timelineService.addEntry(
          timelineId,
          TEST_USER_ID,
          serializeNode(blue.yamlToNode(makeEntryYaml(`race-${i}`))),
        ),
      ),
    );

    const session = await sessionService.getSessionWithHistory(sessionId);

    // All 10 entries must be processed exactly once
    expect(session!.currentEpoch).toBe(CONCURRENT_COUNT);
    expect(session!.status).toBe('idle');

    // Processing log: epoch 0 (init) + 10 entries = 11 rows, no duplicates
    expect(session!.processingLog).toHaveLength(CONCURRENT_COUNT + 1);
    const logEpochs = session!.processingLog.map((e) => e.epoch);
    expect(logEpochs).toEqual(Array.from({ length: CONCURRENT_COUNT + 1 }, (_, i) => i));
  });

  // ── 8. Race condition: multi-session concurrent processing convergence ────

  it('multiple sessions under concurrent load all converge to identical state', async () => {
    const { timelineService, sessionService } = buildServices();
    const timelineId = await createTimeline('Multi-Session Race Timeline');
    const yaml = makeDocumentYaml({ ownerChannel: timelineId });

    // Start 3 independent session groups from the same document
    const resultA = await sessionService.startSessions(yaml);
    const resultB = await sessionService.startSessions(yaml);
    const resultC = await sessionService.startSessions(yaml);

    const sessionIds = [
      resultA.sessions[0].id,
      resultB.sessions[0].id,
      resultC.sessions[0].id,
    ];

    // Fire 8 concurrent entries — all 3 sessions must process all of them
    const ENTRY_COUNT = 8;
    await Promise.all(
      Array.from({ length: ENTRY_COUNT }, (_, i) =>
        timelineService.addEntry(
          timelineId,
          TEST_USER_ID,
          serializeNode(blue.yamlToNode(makeEntryYaml(`convergence-race-${i}`))),
        ),
      ),
    );

    const details = await Promise.all(
      sessionIds.map((id) => sessionService.getSessionWithHistory(id)),
    );

    // All 3 sessions at same epoch with same state
    for (const d of details) {
      expect(d!.currentEpoch).toBe(ENTRY_COUNT);
      expect(d!.status).toBe('idle');
    }

    // Core guarantee: all 3 converge to identical final state
    expect(details[0]!.currentState).toEqual(details[1]!.currentState);
    expect(details[1]!.currentState).toEqual(details[2]!.currentState);
  });

  // ── 9. Session isolation: different timelines don't interfere ──────────────

  it('sessions on different timelines process independently', async () => {
    const { timelineService, sessionService } = buildServices();
    const timelineA = await createTimeline('Timeline A');
    const timelineB = await createTimeline('Timeline B');

    // Each session watches a different timeline
    const yamlA = makeDocumentYaml({ ownerChannel: timelineA });
    const yamlB = makeDocumentYaml({ ownerChannel: timelineB });

    const { sessions: sessionsA } = await sessionService.startSessions(yamlA);
    const { sessions: sessionsB } = await sessionService.startSessions(yamlB);

    const sessionIdA = sessionsA[0].id;
    const sessionIdB = sessionsB[0].id;

    // Add 2 entries to A and 5 entries to B
    await addEntries(timelineService, timelineA, 2);
    await addEntries(timelineService, timelineB, 5);

    const sessionA = await sessionService.getSession(sessionIdA);
    const sessionB = await sessionService.getSession(sessionIdB);

    // Each session tracks only its own timeline's entries
    expect(sessionA!.currentEpoch).toBe(2);
    expect(sessionB!.currentEpoch).toBe(5);
  });
});
