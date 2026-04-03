import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

export function createDbConnection(url?: string) {
  const pool = new pg.Pool({
    connectionString: url || process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/blue_challenge',
  });

  return { db: drizzle(pool), pool };
}
