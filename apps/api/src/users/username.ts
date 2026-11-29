/** Usernames that collide with app routes (contract §3). */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  'api',
  'booking',
  'sign-in',
  'sign-up',
  'settings',
  'bookings',
  'event-types',
  'availability',
  '_next',
  'static',
  'public',
  'health',
  'admin',
  'login',
  'logout',
  'v1',
  'favicon.ico',
  'robots.txt',
  'sitemap.xml',
]);

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 40;
export const USERNAME_PATTERN = /^[a-z0-9-]{3,40}$/;

export function isReservedUsername(value: string): boolean {
  return RESERVED_USERNAMES.has(value.toLowerCase());
}

/** Valid = 3–40 chars of `[a-z0-9-]` and not reserved. */
export function isValidUsername(value: string): boolean {
  return USERNAME_PATTERN.test(value) && !isReservedUsername(value);
}

/**
 * Turns arbitrary text (e.g. an email local part) into a username candidate:
 * lowercase ASCII, `[a-z0-9-]`, no leading/trailing/double dashes, 3–40 chars.
 */
export function slugifyUsername(input: string): string {
  const slug = input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, USERNAME_MAX)
    .replace(/-+$/g, '');
  if (slug.length >= USERNAME_MIN) return slug;
  return `${slug || 'user'}-cal`.replace(/^-/, '').slice(0, USERNAME_MAX);
}

/**
 * First free, non-reserved username derived from `input`: the slug itself,
 * else `slug-2`, `slug-3`, … (trimmed so the suffix fits into 40 chars).
 */
export function pickUsername(
  input: string,
  isTaken: (candidate: string) => boolean,
): string {
  const base = slugifyUsername(input);
  if (!isReservedUsername(base) && !isTaken(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const stem = base.slice(0, USERNAME_MAX - suffix.length).replace(/-+$/, '');
    const candidate = `${stem}${suffix}`;
    if (!isReservedUsername(candidate) && !isTaken(candidate)) return candidate;
  }
}
