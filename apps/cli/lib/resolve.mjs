import { ApiError } from "./errors.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** API ids are UUID v4; booking uids (32 chars base64url) and slugs never match. */
export const isId = (value) => UUID.test(value);

const notFound = (message) => new ApiError(message, { status: 404, code: "not_found" });

/** Event type by id or slug (slug = one `GET /event-types` and match). */
export async function resolveEventType(client, ref) {
  if (isId(ref)) return client.get(`/event-types/${encodeURIComponent(ref)}`);
  const { items } = await client.get("/event-types");
  const match = items.find((item) => item.slug === ref);
  if (!match) throw notFound(`No event type with slug "${ref}". See: vibecal event-types list`);
  return match;
}

/** Schedule by id, or the default schedule for `default`. */
export async function resolveSchedule(client, ref) {
  if (ref !== "default") return client.get(`/schedules/${encodeURIComponent(ref)}`);
  const { items } = await client.get("/schedules");
  const match = items.find((item) => item.isDefault);
  if (!match) throw notFound("No default schedule. See: vibecal schedules list");
  return match;
}

/** Walks `GET /bookings` page by page; `visit(item)` returns true to stop. */
export async function eachBooking(client, query, visit) {
  let cursor;
  do {
    const page = await client.get("/bookings", { ...query, limit: query.limit ?? 100, cursor });
    for (const item of page.items) if (visit(item)) return;
    cursor = page.nextCursor;
  } while (cursor);
}

/** Booking id for an id or uid; a uid is looked up among upcoming bookings (the only ones that can still change). */
export async function resolveBookingId(client, ref) {
  if (isId(ref)) return ref;
  let found = null;
  await eachBooking(client, { status: "upcoming" }, (item) => {
    if (item.uid === ref) found = item;
    return Boolean(found);
  });
  if (!found) throw notFound(`No upcoming booking with uid "${ref}". See: vibecal bookings list`);
  return found.id;
}

/** Booking uid for an id or uid. */
export async function resolveBookingUid(client, ref) {
  if (!isId(ref)) return ref;
  return (await client.get(`/bookings/${encodeURIComponent(ref)}`)).uid;
}
