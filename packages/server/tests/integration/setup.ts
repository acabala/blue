import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';
import { users, timelines } from '../../src/infrastructure/db/drizzle/schema.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Fixed UUID for the single test user (satisfies FK on timelines / sessions) */
export const TEST_USER_ID = '00000000-0000-0000-0000-000000000099';

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
export let db: NodePgDatabase;

export async function setupTestDatabase(): Promise<void> {
  container = await new PostgreSqlContainer('postgres:16-alpine').start();

  pool = new pg.Pool({ connectionString: container.getConnectionUri() });
  db = drizzle(pool);

  // Run the migration SQL file — split on drizzle's statement separator
  const migrationPath = join(
    __dirname,
    '../../src/infrastructure/db/drizzle/migrations/0000_outstanding_fenris.sql',
  );
  const migrationSql = readFileSync(migrationPath, 'utf-8');
  for (const stmt of migrationSql.split('--> statement-breakpoint')) {
    const trimmed = stmt.trim();
    if (trimmed) await pool.query(trimmed);
  }

  // Seed one test user — required by FK on timelines and document_sessions
  await db.insert(users).values({
    id: TEST_USER_ID,
    email: 'integration@test.com',
    passwordHash: 'not-used-in-tests',
  });
}

export async function teardownTestDatabase(): Promise<void> {
  await pool?.end();
  await container?.stop();
}

/** Wipe all data except the seeded user so each test starts clean. */
export async function cleanTables(): Promise<void> {
  await pool.query(
    'TRUNCATE session_processing_log, document_sessions, timeline_entries, timelines',
  );
}

/** Insert a timeline row and return its id. */
export async function createTimeline(name = 'Test Timeline'): Promise<string> {
  const [row] = await db
    .insert(timelines)
    .values({ ownerId: TEST_USER_ID, name })
    .returning({ id: timelines.id });
  return row.id;
}

/**
 * Build a Blue Document YAML with one or more MyOS Timeline Channel contracts.
 * channels: { channelName -> timelineId }
 */
export function makeDocumentYaml(channels: Record<string, string>): string {
  const contractLines = Object.entries(channels)
    .map(
      ([name, id]) =>
        `  ${name}:\n    type: MyOS/MyOS Timeline Channel\n    timelineId: "${id}"`,
    )
    .join('\n');
  return `type: MyOS/Document Session Bootstrap\ncontracts:\n${contractLines}\n`;
}

/** Minimal valid timeline entry YAML. */
export function makeEntryYaml(label = 'event'): string {
  return `type: MyOS/MyOS Timeline Entry\nlabel: "${label}"\n`;
}
