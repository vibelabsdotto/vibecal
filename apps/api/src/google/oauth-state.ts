import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const STATE_TTL_MS = 10 * 60_000;

export interface OAuthState {
  userId: string;
  nonce: string;
  /** Expiry, epoch milliseconds. */
  exp: number;
}

/** HMAC key for OAuth `state`, derived from BETTER_AUTH_SECRET (contract §6). */
export function deriveStateKey(secret: string): Buffer {
  return createHmac('sha256', secret)
    .update('vibecal:google-oauth-state:v1')
    .digest();
}

function sign(payload: string, key: Buffer): Buffer {
  return createHmac('sha256', key).update(payload).digest();
}

/** `<base64url JSON payload>.<base64url HMAC-SHA256>`, valid for 10 minutes. */
export function createState(
  userId: string,
  key: Buffer,
  now = Date.now(),
): string {
  const state: OAuthState = {
    userId,
    nonce: randomBytes(16).toString('base64url'),
    exp: now + STATE_TTL_MS,
  };
  const payload = Buffer.from(JSON.stringify(state)).toString('base64url');
  return `${payload}.${sign(payload, key).toString('base64url')}`;
}

/** The decoded state, or null if it is malformed, tampered with or expired. */
export function verifyState(
  value: string,
  key: Buffer,
  now = Date.now(),
): OAuthState | null {
  const [payload, signature, ...rest] = value.split('.');
  if (!payload || !signature || rest.length > 0) return null;
  const expected = sign(payload, key);
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  try {
    const state = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as Partial<OAuthState>;
    if (
      typeof state.userId !== 'string' ||
      typeof state.nonce !== 'string' ||
      typeof state.exp !== 'number' ||
      state.exp <= now
    ) {
      return null;
    }
    return { userId: state.userId, nonce: state.nonce, exp: state.exp };
  } catch {
    return null;
  }
}
