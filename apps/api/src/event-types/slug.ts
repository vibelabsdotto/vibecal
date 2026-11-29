/** Event type slug (contract §4): lowercase words joined by single dashes. */
export const EVENT_TYPE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const EVENT_TYPE_SLUG_MAX = 60;
const FALLBACK_SLUG = 'event';

/** Title → slug candidate, e.g. "Kaffee & Kuchen (30 Min)" → "kaffee-kuchen-30-min". */
export function slugifyTitle(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, EVENT_TYPE_SLUG_MAX)
    .replace(/-+$/g, '');
  return slug || FALLBACK_SLUG;
}

/** `base`, else `base-2`, `base-3`, … trimmed so the suffix fits into 60 chars. */
export function pickSlug(
  base: string,
  isTaken: (candidate: string) => boolean,
): string {
  if (!isTaken(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const stem = base
      .slice(0, EVENT_TYPE_SLUG_MAX - suffix.length)
      .replace(/-+$/, '');
    const candidate = `${stem}${suffix}`;
    if (!isTaken(candidate)) return candidate;
  }
}
