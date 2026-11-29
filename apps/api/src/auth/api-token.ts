import { createHash, randomBytes } from 'node:crypto';

/** `vcal_` + 48 lowercase hex characters (contract §3). */
export const API_TOKEN_PATTERN = /^vcal_[0-9a-f]{48}$/;
export const API_TOKEN_PREFIX_LENGTH = 12;

export interface GeneratedApiToken {
  /** Plaintext, shown to the user exactly once. */
  token: string;
  /** SHA-256 hex, the only form stored. */
  hash: string;
  /** First 12 characters, safe to display. */
  prefix: string;
}

export function generateApiToken(): GeneratedApiToken {
  const token = `vcal_${randomBytes(24).toString('hex')}`;
  return {
    token,
    hash: hashApiToken(token),
    prefix: token.slice(0, API_TOKEN_PREFIX_LENGTH),
  };
}

export function hashApiToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
