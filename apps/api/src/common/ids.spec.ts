import { newBookingUid, newId, nowIso } from './ids';

describe('ids', () => {
  it('creates uuid v4 ids', () => {
    expect(newId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('creates 32-char base64url booking uids', () => {
    expect(newBookingUid()).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(newBookingUid()).not.toBe(newBookingUid());
  });

  it('formats now as ISO-8601 UTC', () => {
    const iso = nowIso();
    expect(new Date(iso).toISOString()).toBe(iso);
  });
});
