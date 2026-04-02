import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { UserRepository, User } from '../../../domain/user/UserRepository.js';
import { users } from '../drizzle/schema.js';

export class PgUserRepository implements UserRepository {
  constructor(private db: NodePgDatabase) {}

  async findByEmail(email: string): Promise<User | null> {
    const [row] = await this.db.select().from(users).where(eq(users.email, email)).limit(1);
    return row ? this.map(row) : null;
  }

  async findById(id: string): Promise<User | null> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return row ? this.map(row) : null;
  }

  async create(data: Pick<User, 'email' | 'passwordHash'>): Promise<User> {
    const [row] = await this.db
      .insert(users)
      .values({ email: data.email, passwordHash: data.passwordHash })
      .returning();
    if (!row) throw new Error('User insert returned no row');
    return this.map(row);
  }

  private map(row: typeof users.$inferSelect): User {
    return {
      id: row.id,
      email: row.email,
      passwordHash: row.passwordHash,
      createdAt: row.createdAt,
    };
  }
}
