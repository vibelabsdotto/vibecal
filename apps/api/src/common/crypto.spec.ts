import { randomBytes } from 'node:crypto';
import { decrypt, encrypt, parseEncryptionKey } from './crypto';

describe('crypto', () => {
  const key = randomBytes(32);

  it('round-trips and uses the v1:<iv>:<tag>:<ciphertext> format', () => {
    const payload = encrypt('ya29.secret-access-token', key);
    expect(payload).toMatch(
      /^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/,
    );
    expect(decrypt(payload, key)).toBe('ya29.secret-access-token');
  });

  it('uses a fresh IV per encryption', () => {
    expect(encrypt('same', key)).not.toBe(encrypt('same', key));
  });

  it('rejects a wrong key and tampered ciphertext', () => {
    const payload = encrypt('secret', key);
    expect(() => decrypt(payload, randomBytes(32))).toThrow();
    const [v, iv, tag, ct] = payload.split(':');
    const flipped = Buffer.from(ct, 'base64');
    flipped[0] ^= 0xff;
    expect(() =>
      decrypt([v, iv, tag, flipped.toString('base64')].join(':'), key),
    ).toThrow();
    expect(() => decrypt('v2:a:b:c', key)).toThrow('Unsupported');
  });

  it('parses only 32-byte base64 keys', () => {
    const b64 = key.toString('base64');
    expect(parseEncryptionKey(b64).equals(key)).toBe(true);
    expect(() =>
      parseEncryptionKey(randomBytes(16).toString('base64')),
    ).toThrow('32 bytes');
    expect(() => parseEncryptionKey('not base64 at all!')).toThrow();
  });
});
