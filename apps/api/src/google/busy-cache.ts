import type { Interval } from '../availability/slots';

interface Entry {
  expiresAt: number;
  busy: Interval[];
}

/**
 * Short-lived in-memory cache of Google free/busy answers per host and
 * window (contract §13 "Google"). `invalidate` drops a host's entries and
 * bumps its generation, so a request that started before the invalidation
 * cannot store its now stale answer.
 */
export class BusyCache {
  private readonly entries = new Map<string, Map<string, Entry>>();
  private readonly generations = new Map<string, number>();

  constructor(
    private readonly ttlMs = 60_000,
    private readonly now: () => number = () => Date.now(),
    private readonly maxEntriesPerUser = 32,
  ) {}

  get(userId: string, key: string): Interval[] | undefined {
    const entry = this.entries.get(userId)?.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.get(userId)?.delete(key);
      return undefined;
    }
    return entry.busy.map((interval) => ({ ...interval }));
  }

  generation(userId: string): number {
    return this.generations.get(userId) ?? 0;
  }

  /** Stores `busy` unless the host was invalidated since `generation` was read. */
  set(userId: string, key: string, busy: Interval[], generation: number): void {
    if (generation !== this.generation(userId)) return;
    const now = this.now();
    const forUser = this.entries.get(userId) ?? new Map<string, Entry>();
    for (const [k, entry] of forUser) {
      if (entry.expiresAt <= now) forUser.delete(k);
    }
    forUser.delete(key);
    while (forUser.size >= this.maxEntriesPerUser) {
      const oldest = forUser.keys().next().value;
      if (oldest === undefined) break;
      forUser.delete(oldest);
    }
    forUser.set(key, {
      expiresAt: now + this.ttlMs,
      busy: busy.map((interval) => ({ ...interval })),
    });
    this.entries.set(userId, forUser);
  }

  invalidate(userId: string): void {
    this.entries.delete(userId);
    this.generations.set(userId, this.generation(userId) + 1);
  }
}
