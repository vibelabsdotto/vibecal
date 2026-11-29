import { EVENT_TYPE_SLUG_PATTERN, pickSlug, slugifyTitle } from './slug';

describe('event type slug', () => {
  it('slugifies titles', () => {
    expect(slugifyTitle('Kaffee & Kuchen (30 Min)')).toBe(
      'kaffee-kuchen-30-min',
    );
    expect(slugifyTitle('Größe Beratung')).toBe('grosse-beratung');
    expect(slugifyTitle('  ---  ')).toBe('event');
    expect(slugifyTitle('a'.repeat(80))).toHaveLength(60);
    expect(slugifyTitle(`${'a'.repeat(59)} b`)).toBe('a'.repeat(59));
  });

  it('produces slugs matching the contract pattern', () => {
    for (const title of ['Intro Call', 'ÄÖÜ', '1:1 / sync', '🎉 Party 🎉']) {
      expect(slugifyTitle(title)).toMatch(EVENT_TYPE_SLUG_PATTERN);
    }
  });

  it('dedupes with numeric suffixes', () => {
    const taken = new Set(['intro', 'intro-2']);
    expect(pickSlug('intro', (s) => taken.has(s))).toBe('intro-3');
    expect(pickSlug('free', () => false)).toBe('free');
    const long = 'a'.repeat(60);
    expect(pickSlug(long, (s) => s === long)).toBe(`${'a'.repeat(58)}-2`);
  });
});
