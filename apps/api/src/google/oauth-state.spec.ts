import {
  createState,
  deriveStateKey,
  STATE_TTL_MS,
  verifyState,
} from './oauth-state';

describe('OAuth state', () => {
  const key = deriveStateKey('a-better-auth-secret-of-at-least-32-chars');
  const now = Date.parse('2026-03-02T08:00:00Z');

  it('round-trips userId with a nonce and a 10 minute expiry', () => {
    const state = createState('user-1', key, now);
    const decoded = verifyState(state, key, now + 1000);
    expect(decoded).toEqual({
      userId: 'user-1',
      nonce: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
      exp: now + STATE_TTL_MS,
    });
    expect(STATE_TTL_MS).toBe(600_000);
    expect(createState('user-1', key, now)).not.toBe(state);
  });

  it('rejects expired state', () => {
    const state = createState('user-1', key, now);
    expect(verifyState(state, key, now + STATE_TTL_MS - 1)).not.toBeNull();
    expect(verifyState(state, key, now + STATE_TTL_MS)).toBeNull();
  });

  it('rejects a tampered payload or signature and a foreign key', () => {
    const state = createState('user-1', key, now);
    const [payload, signature] = state.split('.');
    const forged = Buffer.from(
      JSON.stringify({ userId: 'attacker', nonce: 'x', exp: now + 1e6 }),
    ).toString('base64url');
    expect(verifyState(`${forged}.${signature}`, key, now)).toBeNull();
    const flipped = `${signature.slice(0, -2)}${signature.endsWith('AA') ? 'BB' : 'AA'}`;
    expect(verifyState(`${payload}.${flipped}`, key, now)).toBeNull();
    expect(
      verifyState(
        state,
        deriveStateKey('another-secret-another-secret-123'),
        now,
      ),
    ).toBeNull();
  });

  it('rejects malformed values', () => {
    for (const bad of ['', 'abc', 'a.b.c', '.', 'x.']) {
      expect(verifyState(bad, key, now)).toBeNull();
    }
  });
});
