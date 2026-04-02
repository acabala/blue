/**
 * Demo seed script — creates two timelines, starts a two-channel session,
 * then adds several entries to show deterministic processing in action.
 *
 * Usage:  pnpm seed
 */
import 'dotenv/config';
import { sql } from 'drizzle-orm';
import { createDbConnection } from '../src/infrastructure/db/drizzle/connection.js';
import { PgTimelineRepository } from '../src/infrastructure/db/repositories/PgTimelineRepository.js';
import { PgSessionRepository } from '../src/infrastructure/db/repositories/PgSessionRepository.js';
import { TimelineService } from '../src/application/timeline/TimelineService.js';
import { SessionService } from '../src/application/session/SessionService.js';
import { ProcessingService } from '../src/application/session/ProcessingService.js';
import { blue } from '../src/infrastructure/blue/BlueContext.js';
import { serializeNode } from '../src/infrastructure/blue/DocumentStateSerializer.js';

const DEV_USER_ID = '00000000-0000-0000-0000-000000000001';

const db = createDbConnection();

// ── ensure dev user exists ────────────────────────────────────────────────────
await db.execute(sql`
  INSERT INTO users (id, email, password_hash)
  VALUES (${DEV_USER_ID}, 'dev@localhost', 'not-used')
  ON CONFLICT DO NOTHING
`);

// ── wire services ─────────────────────────────────────────────────────────────
const timelineRepo = new PgTimelineRepository(db);
const sessionRepo  = new PgSessionRepository(db);
const processing   = new ProcessingService(db);
const timelines    = new TimelineService(timelineRepo, processing);
const sessions     = new SessionService(sessionRepo, timelineRepo);

// ── create two timelines ──────────────────────────────────────────────────────
const tlA = await timelines.createTimeline(
  DEV_USER_ID,
  'Consent Flow — Alice',
  'Alice\'s channel for the consent flow demo',
);
const tlB = await timelines.createTimeline(
  DEV_USER_ID,
  'Consent Flow — Bob',
  'Bob\'s channel for the consent flow demo',
);

console.log(`Created timeline A: ${tlA.id}  (${tlA.name})`);
console.log(`Created timeline B: ${tlB.id}  (${tlB.name})`);

// ── start a two-channel session ───────────────────────────────────────────────
const documentYaml = `type: MyOS/Document Session Bootstrap
contracts:
  aliceChannel:
    type: MyOS/MyOS Timeline Channel
    timelineId: "${tlA.id}"
  bobChannel:
    type: MyOS/MyOS Timeline Channel
    timelineId: "${tlB.id}"
`;

const { documentGroupId, sessions: created } = await sessions.startSessions(documentYaml);
console.log(`\nStarted ${created.length} sessions  (group: ${documentGroupId})`);
for (const s of created) {
  console.log(`  session ${s.id}  channel=${s.channelName}  epoch=${s.currentEpoch}`);
}

// ── add entries to Alice's timeline ──────────────────────────────────────────
const aliceEntries = [
  `type: MyOS/MyOS Timeline Entry\nlabel: "Consent request initiated"\n`,
  `type: MyOS/MyOS Timeline Entry\nlabel: "Terms presented to user"\n`,
  `type: MyOS/MyOS Timeline Entry\nlabel: "User accepted terms"\n`,
];

console.log('\nAdding entries to Alice\'s timeline…');
for (const yaml of aliceEntries) {
  const entry = await timelines.addEntry(
    tlA.id,
    DEV_USER_ID,
    serializeNode(blue.yamlToNode(yaml)),
  );
  console.log(`  seq #${entry!.sequenceNumber}  ${yaml.split('\n')[1]}`);
}

// ── add entries to Bob's timeline ────────────────────────────────────────────
const bobEntries = [
  `type: MyOS/MyOS Timeline Entry\nlabel: "Participant invited"\n`,
  `type: MyOS/MyOS Timeline Entry\nlabel: "Participant acknowledged"\n`,
];

console.log('\nAdding entries to Bob\'s timeline…');
for (const yaml of bobEntries) {
  const entry = await timelines.addEntry(
    tlB.id,
    DEV_USER_ID,
    serializeNode(blue.yamlToNode(yaml)),
  );
  console.log(`  seq #${entry!.sequenceNumber}  ${yaml.split('\n')[1]}`);
}

// ── print final session state ─────────────────────────────────────────────────
console.log('\nFinal session epochs:');
for (const s of created) {
  const detail = await sessions.getSessionWithHistory(s.id);
  console.log(`  ${s.channelName}  epoch=${detail!.currentEpoch}  status=${detail!.status}  log entries=${detail!.processingLog.length}`);
}

console.log('\nSeed complete. Open http://localhost:5173 to explore the data.');
process.exit(0);
