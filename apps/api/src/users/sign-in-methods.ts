import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../database/database.service';
import { account } from '../database/schema';

export const CREDENTIAL_PROVIDER = 'credential';
export const GOOGLE_PROVIDER = 'google';

export interface SignInAccounts {
  hasPassword: boolean;
  googleLinked: boolean;
  /** Email of the linked Google account, from its stored id token. */
  googleEmail: string | null;
}

const NONE: SignInAccounts = {
  hasPassword: false,
  googleLinked: false,
  googleEmail: null,
};

/** Better Auth sign-in accounts (password, Google) per user id. */
export function loadSignInAccounts(
  db: Db,
  userIds: string[],
): Map<string, SignInAccounts> {
  const result = new Map<string, SignInAccounts>();
  if (userIds.length === 0) return result;
  const rows = db
    .select({
      userId: account.userId,
      providerId: account.providerId,
      password: account.password,
      idToken: account.idToken,
    })
    .from(account)
    .where(
      and(
        inArray(account.userId, userIds),
        inArray(account.providerId, [CREDENTIAL_PROVIDER, GOOGLE_PROVIDER]),
      ),
    )
    .all();
  for (const row of rows) {
    const entry = { ...(result.get(row.userId) ?? NONE) };
    if (row.providerId === CREDENTIAL_PROVIDER && row.password) {
      entry.hasPassword = true;
    }
    if (row.providerId === GOOGLE_PROVIDER) {
      entry.googleLinked = true;
      entry.googleEmail = idTokenEmail(row.idToken) ?? entry.googleEmail;
    }
    result.set(row.userId, entry);
  }
  return result;
}

export function signInAccountsOf(db: Db, userId: string): SignInAccounts {
  return loadSignInAccounts(db, [userId]).get(userId) ?? NONE;
}

export function deleteGoogleSignIn(db: Db, userId: string): void {
  db.delete(account)
    .where(
      and(eq(account.userId, userId), eq(account.providerId, GOOGLE_PROVIDER)),
    )
    .run();
}

/** `email` claim of a JWT payload; the token came from Google's token endpoint. */
export function idTokenEmail(idToken: string | null): string | null {
  const payload = idToken?.split('.')[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as { email?: unknown };
    return typeof claims.email === 'string' ? claims.email : null;
  } catch {
    return null;
  }
}
