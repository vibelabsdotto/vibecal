import { randomBytes, randomUUID } from 'node:crypto';

/** UUID v4 primary key (contract §4). */
export function newId(): string {
  return randomUUID();
}

/** Public booking handle: 24 random bytes as base64url = 32 characters. */
export function newBookingUid(): string {
  return randomBytes(24).toString('base64url');
}

/** Current time as ISO-8601 UTC string, the storage format of every timestamp. */
export function nowIso(): string {
  return new Date().toISOString();
}
