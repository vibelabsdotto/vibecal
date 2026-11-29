import { BusyCache } from './busy-cache';

describe('BusyCache', () => {
  let now = 0;
  const cache = () => new BusyCache(60_000, () => now, 2);
  const busy = [{ start: 1, end: 2 }];

  beforeEach(() => {
    now = 1_000_000;
  });

  it('serves an entry for 60 s per host and window', () => {
    const c = cache();
    c.set('host', 'w1', busy, c.generation('host'));
    expect(c.get('host', 'w1')).toEqual(busy);
    expect(c.get('host', 'w2')).toBeUndefined();
    expect(c.get('other', 'w1')).toBeUndefined();
    now += 59_999;
    expect(c.get('host', 'w1')).toEqual(busy);
    now += 1;
    expect(c.get('host', 'w1')).toBeUndefined();
  });

  it('invalidate drops the host entries only', () => {
    const c = cache();
    c.set('host', 'w1', busy, c.generation('host'));
    c.set('other', 'w1', busy, c.generation('other'));
    c.invalidate('host');
    expect(c.get('host', 'w1')).toBeUndefined();
    expect(c.get('other', 'w1')).toEqual(busy);
  });

  it('does not store an answer fetched before an invalidation', () => {
    const c = cache();
    const generation = c.generation('host');
    c.invalidate('host');
    c.set('host', 'w1', busy, generation);
    expect(c.get('host', 'w1')).toBeUndefined();
  });

  it('keeps at most maxEntriesPerUser windows and returns copies', () => {
    const c = cache();
    c.set('host', 'w1', busy, 0);
    c.set('host', 'w2', busy, 0);
    c.set('host', 'w3', busy, 0);
    expect(c.get('host', 'w1')).toBeUndefined();
    for (const interval of c.get('host', 'w3') ?? []) interval.end = 99;
    expect(c.get('host', 'w3')).toEqual(busy);
  });
});
