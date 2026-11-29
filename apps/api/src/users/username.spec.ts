import { isValidUsername, pickUsername, slugifyUsername } from './username';

describe('username', () => {
  it('slugifies email local parts', () => {
    expect(slugifyUsername('Max.Mustermann')).toBe('max-mustermann');
    expect(slugifyUsername('jürgen_straße+cal')).toBe('jurgen-strasse-cal');
    expect(slugifyUsername('ab')).toBe('ab-cal');
    expect(slugifyUsername('...')).toBe('user-cal');
    expect(slugifyUsername('a'.repeat(60))).toHaveLength(40);
  });

  it('skips reserved and taken names with numeric suffixes', () => {
    const taken = new Set(['max', 'max-2']);
    expect(pickUsername('max', (c) => taken.has(c))).toBe('max-3');
    expect(pickUsername('settings', () => false)).toBe('settings-2');
    expect(pickUsername('a'.repeat(40), (c) => c === 'a'.repeat(40))).toBe(
      `${'a'.repeat(38)}-2`,
    );
  });

  it('validates usernames', () => {
    expect(isValidUsername('max-mustermann')).toBe(true);
    expect(isValidUsername('booking')).toBe(false);
    expect(isValidUsername('Max')).toBe(false);
    expect(isValidUsername('ab')).toBe(false);
  });
});
