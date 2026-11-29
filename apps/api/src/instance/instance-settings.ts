import { eq, sql } from 'drizzle-orm';
import { nowIso } from '../common/ids';
import type { AppConfig } from '../config/app-config';
import type { Db } from '../database/database.service';
import { instanceSettings, user } from '../database/schema';

const SINGLETON_ID = 1;

/**
 * Admin-controlled registration (contract §3/§4). Without a stored row the
 * value comes from `AUTH_DISABLE_SIGNUP`, which is only the initial default.
 */
export function readSignupOpen(db: Db, config: AppConfig): boolean {
  const row = db
    .select({ signupOpen: instanceSettings.signupOpen })
    .from(instanceSettings)
    .where(eq(instanceSettings.id, SINGLETON_ID))
    .get();
  return row ? row.signupOpen : !config.authDisableSignup;
}

export function writeSignupOpen(db: Db, signupOpen: boolean): void {
  const updatedAt = nowIso();
  db.insert(instanceSettings)
    .values({ id: SINGLETON_ID, signupOpen, updatedAt })
    .onConflictDoUpdate({
      target: instanceSettings.id,
      set: { signupOpen, updatedAt },
    })
    .run();
}

export function hasUsers(db: Db): boolean {
  return db.select({ id: user.id }).from(user).limit(1).get() !== undefined;
}

/**
 * Makes `userId` admin if the instance has no admin yet. One statement, so
 * concurrent sign-ups on an empty instance cannot both become admin.
 */
export function promoteIfNoAdmin(db: Db, userId: string): void {
  db.run(
    sql`update ${user} set role = 'admin', email_verified = 1 where id = ${userId} and not exists (select 1 from ${user} where role = 'admin')`,
  );
}
