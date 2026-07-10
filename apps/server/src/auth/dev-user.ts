import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { schema } from '../db/client';

/**
 * M1 (Better Auth: Google/GitHub OAuth + email OTP) replaces this file.
 *
 * Until then every request runs as this seeded dev user, but the userId
 * column is already on every table — so swapping in real auth is a matter of
 * reading the id from the session cookie instead of this constant.
 */
export const DEV_USER_ID = 'dev-user';

export function ensureDevUser(db: Db): void {
  const existing = db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, DEV_USER_ID))
    .get();
  if (!existing) {
    db.insert(schema.users)
      .values({ id: DEV_USER_ID, email: 'dev@haven.local', name: 'Michael' })
      .run();
  }
}
