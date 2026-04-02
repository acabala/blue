import 'dotenv/config';
import { sql } from 'drizzle-orm';
import { createApp } from './infrastructure/http/app.js';
import { createDbConnection } from './infrastructure/db/drizzle/connection.js';

const port = parseInt(process.env.PORT || '3000', 10);

// Fixed dev user that the auth stub uses (X-User-Id header default).
const DEV_USER_ID = '00000000-0000-0000-0000-000000000001';

async function main() {
  const db = createDbConnection();

  // Ensure the dev user exists — required by FK constraints on timelines/sessions.
  await db.execute(sql`
    INSERT INTO users (id, email, password_hash)
    VALUES (${DEV_USER_ID}, 'dev@localhost', 'not-used')
    ON CONFLICT (id) DO NOTHING
  `);

  const app = createApp(db);

  app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
