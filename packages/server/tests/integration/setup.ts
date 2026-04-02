import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { readFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';
import { users, timelines } from '../../src/infrastructure/db/drizzle/schema.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export const TEST_USER_ID = '00000000-0000-0000-0000-000000000099';
export const TEST_USER_B_ID = '00000000-0000-0000-0000-000000000098';

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
export let db: NodePgDatabase;

export async function setupTestDatabase(): Promise<void> {
  container = await new PostgreSqlContainer('postgres:16-alpine').start();
  pool = new pg.Pool({ connectionString: container.getConnectionUri() });
  db = drizzle(pool);

  // Apply all migration files in order
  const migrationsDir = join(
    __dirname,
    '../../src/infrastructure/db/drizzle/migrations',
  );
  const sqlFiles = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of sqlFiles) {
    const migrationSql = readFileSync(join(migrationsDir, file), 'utf-8');
    for (const stmt of migrationSql.split('--> statement-breakpoint')) {
      const trimmed = stmt.trim();
      if (trimmed) await pool.query(trimmed);
    }
  }

  await db.insert(users).values([
    { id: TEST_USER_ID, email: 'user-a@test.com', passwordHash: 'not-used' },
    { id: TEST_USER_B_ID, email: 'user-b@test.com', passwordHash: 'not-used' },
  ]);
}

export async function teardownTestDatabase(): Promise<void> {
  await pool?.end();
  await container?.stop();
}

export async function cleanTables(): Promise<void> {
  await pool.query(
    'TRUNCATE document_group_timelines, session_processing_log, document_sessions, timeline_entries, timelines',
  );
}

export async function createTimeline(name = 'Test Timeline', ownerId = TEST_USER_ID): Promise<string> {
  const [row] = await db
    .insert(timelines)
    .values({ ownerId, name })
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
