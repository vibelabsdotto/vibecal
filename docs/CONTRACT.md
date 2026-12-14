# VibeCal — Contract v1

Binding for `apps/api`, `apps/web`, `apps/cli`. Deviate only by updating this document first.

VibeCal is a minimal, self-hosted scheduling app (Calendly-style): a host connects Google Calendar, publishes booking pages, and invitees pick a slot. Each booking becomes an event in the host's Google Calendar with a Google Meet link, and Google sends the invitation to the invitee.

It is an independent VibeLabs rewrite derived from [Cal.diy](https://github.com/calcom/cal.diy) (MIT, revision `ae027bb70e694e2d2c44569f398d6cbcee0389b1`, reference checkout in `~/Coding/_ref/cal.diy`). Port domain logic (slot generation, availability, Google Calendar handling, booker UX) from there. Do not copy its monorepo, tRPC, Prisma, app store or enterprise code.

## 0. Scope

In: users (hosts) with roles `admin|user`, email/password and Google sign-in, admin-managed users and registration, Google Calendar connection (one Google account per user), event types, availability schedules with date overrides, public booking pages, bookings with Google Meet, cancel and reschedule by invitee and host, API tokens, agent CLI, Docker Compose deploy.

Out (v1 non-goals): teams, round robin, workflows, webhooks, payments, other calendars or video apps, custom booking questions, emails sent by VibeCal itself (Google sends invites, updates and cancellations), SMS, embeds SDK, routing forms, organizations, SSO beyond Google sign-in.

## 1. Repository layout

npm workspaces, Node >= 22, TypeScript strict.

| Path | Package | What |
| --- | --- | --- |
| `apps/api` | `@vibecal/api` | NestJS 11, drizzle-orm + better-sqlite3, Better Auth |
| `apps/web` | `@vibecal/web` | Next.js 16 App Router, Tailwind v4, shadcn `base-nova` (Base UI), Geist, lucide, next-themes |
| `apps/cli` | `vibecal` (bin `vibecal`) | plain ESM, zero runtime deps |
| `skills/vibecal/SKILL.md` | | agent skill: how to operate VibeCal via CLI |
| `docs/feature-map.md` | | feature vocabulary for runtime verification |
| `docker-compose.yaml` | | production / self-host stack (api + web + volume) |

Reference implementation for conventions (not to copy blindly): `~/Coding/vibe-crm` (same stack, SQLite, Better Auth, API tokens, CLI with contexts). UI reference: `~/Coding/vibe-crm/apps/web`, `~/Coding/openfibu/apps/web`, `~/Coding/vibeschedule/apps/frontend` (shadcn base-nova, sidebar app shell).

Local ports: web `3040`, api `3140`.

## 2. Routing: one public origin

The browser, Google OAuth and the CLI only talk to the web origin (`WEB_URL`, prod `https://cal.vibelabs.to`). Next.js rewrites `/api/:path*` to `${API_URL}/api/:path*` (internal, `http://api:3140` in compose, `http://localhost:3140` locally). The API serves everything under the global prefix `/api`:

- `/api/auth/*` Better Auth
- `/api/v1/*` REST (authenticated and public)
- `/api/health` → `200 {"ok":true,"db":true}`

Security headers: `X-Frame-Options: DENY` everywhere except public booking pages (`/[username]`, `/[username]/[slug]`, `/booking/[uid]`), which send `Content-Security-Policy: frame-ancestors *` so people can iframe them.

## 3. Auth

- Better Auth email + password, cookie sessions, `baseURL = BETTER_AUTH_URL` (= `WEB_URL`), `trustedOrigins = [WEB_URL]`.
- Google sign-in: Better Auth `socialProviders.google`, enabled only when `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are set (same OAuth client as the calendar connection), scopes `openid email profile` only, `prompt=select_account`. Callback `${BETTER_AUTH_URL}/api/auth/callback/google` (Better Auth default). Google sign-in never connects the calendar; that stays the separate connection of §6. OAuth tokens of the sign-in account are stored encrypted by Better Auth (`account.encryptOAuthTokens`) and not used.
- Account linking: `account.accountLinking` with `trustedProviders: ['google']` (Better Auth default `requireLocalEmailVerified: true`), so a Google sign-in links automatically only to an existing account whose email counts as verified: accounts created by an admin and admins themselves (the first user, every promoted admin; `ensureAdmin` marks admins verified on start). A self-registered email+password account is never linked implicitly — otherwise anyone could pre-register someone's address and keep password access after the real owner signs in with Google; its owner links Google from Settings while signed in. A signed-in user links Google explicitly with Better Auth `linkSocial` (the Google email must equal the account email) and unlinks it with `DELETE /v1/me/sign-in-methods/google`, which is refused (`409`) when the user has no password.
- Sign-up gate (instance setting `signupOpen`, §4 `instance_settings`): applies to email sign-up and to a Google sign-in of an unknown email (= new account). The very first user of an empty instance can always register. Closed → email sign-up answers `403 {code: "SIGNUP_DISABLED"}`; a Google sign-up redirects to `${WEB_URL}/sign-in?error=SIGNUP_DISABLED`. Admins create accounts regardless of the gate (`POST /v1/admin/users`). The gate is checked in `databaseHooks.user.create.before`; only the admin create path bypasses it, explicitly.
- Roles: `user.role` is `admin|user`. `databaseHooks.user.create.after` promotes the new user to `admin` with one atomic `UPDATE … WHERE NOT EXISTS (admin)`, so the first user ever created becomes admin even under concurrent sign-ups. At least one admin always remains: demoting or deleting the last admin → `409 conflict`. Admin routes (`/v1/admin/*`) accept the session or API token of an admin; anyone else → `403 forbidden`.
- On user creation: `databaseHooks.user.create.before` sets `username` (NOT NULL, so it must exist at insert; from email local part, slugified `[a-z0-9-]`, 3–40 chars, numeric suffix on collision, never a reserved name); `databaseHooks.user.create.after` creates default schedule "Working hours" Mon–Fri 09:00–17:00 in the user's `timeZone` (from sign-up payload, default `Europe/Berlin`), create default event type `30min` ("30 Minute Meeting", 30 min).
- Reserved usernames: `api`, `booking`, `sign-in`, `sign-up`, `settings`, `bookings`, `event-types`, `availability`, `_next`, `static`, `public`, `health`, `admin`, `login`, `logout`, `v1`, `favicon.ico`, `robots.txt`, `sitemap.xml`.
- API tokens: format `vcal_<48 hex>`, stored as SHA-256 hex hash, `prefix` = first 12 chars, sent as `Authorization: Bearer <token>`. A token acts as its owning user. Session OR token is accepted on every authenticated route.
- Tenant isolation: every authenticated query is scoped by `user_id`. Foreign IDs return 404, never 403.

## 4. Storage — SQLite

drizzle + better-sqlite3. File `DATABASE_PATH` (prod `/data/vibecal.sqlite`, local `./data/vibecal.sqlite` relative to `apps/api`). Pragmas: WAL, `busy_timeout=5000`, `foreign_keys=ON`. Migrations generated with drizzle-kit into `apps/api/drizzle/`, applied on API start. IDs are UUID v4 (TEXT) unless noted; timestamps are ISO-8601 UTC TEXT.

### Better Auth tables `user`, `session`, `account`, `verification`

`user` additional fields: `role` TEXT NOT NULL DEFAULT `'user'` (`admin|user`), `username` TEXT UNIQUE NOT NULL, `time_zone` TEXT NOT NULL DEFAULT `'Europe/Berlin'` (IANA), `locale` TEXT NOT NULL DEFAULT `'de'` (`de|en`), `time_format` INTEGER NOT NULL DEFAULT `24` (`12|24`), `week_start` INTEGER NOT NULL DEFAULT `1` (0=Sunday, 1=Monday).

Migration `0002_admin_roles` adds `role` and, on a database that has users but no admin, makes the earliest-created user (`created_at`, then `id`) `admin`. The same promotion runs on every API start after the migrations, so an instance with users always has an admin.

### `instance_settings`

Singleton: `id` INTEGER PK (always `1`, CHECK), `signup_open` INTEGER (boolean) NOT NULL, `updated_at` TEXT NOT NULL. Without a row, `signupOpen` = `AUTH_DISABLE_SIGNUP !== 'true'`; the first `PATCH /v1/admin/settings` writes the row, after which the env value no longer matters.

### `google_connections`

`id` PK, `user_id` UNIQUE NOT NULL → `user(id)` ON DELETE CASCADE, `google_email` TEXT NOT NULL, `access_token_enc` TEXT NOT NULL, `refresh_token_enc` TEXT NOT NULL, `expires_at` TEXT NOT NULL, `scope` TEXT NOT NULL, `target_calendar_id` TEXT NOT NULL DEFAULT `'primary'`, `status` TEXT NOT NULL DEFAULT `'active'` (`active|invalid`), `created_at`, `updated_at`.
Tokens are encrypted with AES-256-GCM using `ENCRYPTION_KEY` (32 bytes, base64). Format `v1:<iv b64>:<tag b64>:<ciphertext b64>`.

### `google_calendars`

`id` PK, `connection_id` NOT NULL → `google_connections(id)` ON DELETE CASCADE, `calendar_id` TEXT NOT NULL, `summary` TEXT NOT NULL, `is_primary` INTEGER NOT NULL DEFAULT 0, `access_role` TEXT NOT NULL, `check_conflicts` INTEGER NOT NULL DEFAULT 0, UNIQUE(`connection_id`,`calendar_id`). On connect, the primary calendar gets `check_conflicts=1`.

### `schedules`

`id` PK, `user_id` NOT NULL → `user(id)` CASCADE, `name` TEXT NOT NULL, `time_zone` TEXT NOT NULL, `is_default` INTEGER NOT NULL DEFAULT 0, `created_at`, `updated_at`. Exactly one default per user (API-enforced).

### `schedule_rules`

`id` PK, `schedule_id` NOT NULL → `schedules(id)` CASCADE, `weekday` INTEGER NOT NULL (0=Sunday … 6=Saturday), `start_minute` INTEGER NOT NULL, `end_minute` INTEGER NOT NULL (0–1440, start < end). Several intervals per weekday allowed, non-overlapping (API-validated).

### `schedule_overrides`

`id` PK, `schedule_id` NOT NULL → `schedules(id)` CASCADE, `date` TEXT NOT NULL (`YYYY-MM-DD` in schedule time zone), `start_minute` INTEGER NULL, `end_minute` INTEGER NULL. A row with both NULL = unavailable all day. All override rows of a date replace that weekday's rules for that date.

### `event_types`

`id` PK, `user_id` NOT NULL → `user(id)` CASCADE, `slug` TEXT NOT NULL (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, max 60), UNIQUE(`user_id`,`slug`), `title` TEXT NOT NULL (max 120), `description` TEXT NOT NULL DEFAULT `''` (max 2000, plain text), `duration_minutes` INTEGER NOT NULL (5–480), `slot_interval_minutes` INTEGER NULL (5–480; NULL = duration), `buffer_before_minutes` INTEGER NOT NULL DEFAULT 0 (0–240), `buffer_after_minutes` INTEGER NOT NULL DEFAULT 0 (0–240), `minimum_notice_minutes` INTEGER NOT NULL DEFAULT 120 (0–43200), `booking_window_days` INTEGER NOT NULL DEFAULT 60 (1–365), `schedule_id` NULL → `schedules(id)` ON DELETE SET NULL (NULL = user's default schedule), `hidden` INTEGER NOT NULL DEFAULT 0, `position` INTEGER NOT NULL DEFAULT 0, `created_at`, `updated_at`.

### `bookings`

`id` PK, `uid` TEXT UNIQUE NOT NULL (32 chars base64url random, public handle), `user_id` NOT NULL → `user(id)` CASCADE, `event_type_id` NULL → `event_types(id)` SET NULL, `title` TEXT NOT NULL, `start_time` TEXT NOT NULL, `end_time` TEXT NOT NULL, `attendee_name` TEXT NOT NULL (max 120), `attendee_email` TEXT NOT NULL, `attendee_time_zone` TEXT NOT NULL, `attendee_locale` TEXT NOT NULL DEFAULT `'de'`, `notes` TEXT NOT NULL DEFAULT `''` (max 2000), `status` TEXT NOT NULL DEFAULT `'accepted'` (`accepted|cancelled`), `google_calendar_id` TEXT NULL, `google_event_id` TEXT NULL, `meet_url` TEXT NULL, `cancellation_reason` TEXT NOT NULL DEFAULT `''`, `cancelled_by` TEXT NULL (`host|attendee`), `reschedule_count` INTEGER NOT NULL DEFAULT 0, `google_sync_pending` INTEGER (boolean) NOT NULL DEFAULT 0, `created_at`, `updated_at`. Indexes (`user_id`,`start_time`), (`user_id`,`created_at`).

### `api_tokens`

`id` PK, `user_id` NOT NULL → `user(id)` CASCADE, `name` TEXT NOT NULL, `token_hash` TEXT UNIQUE NOT NULL, `prefix` TEXT NOT NULL, `created_at`, `last_used_at` NULL.

## 5. Availability and slots

Pure module `apps/api/src/availability/slots.ts` (no I/O) plus unit tests. Port the semantics from Cal.diy `packages/features/schedules/lib/slots.ts` and `packages/features/availability/lib/getUserAvailability.ts`. Time-zone math with `@date-fns/tz` + `date-fns` v4 (or Luxon), DST-correct.

1. Working intervals: for each local date of the schedule time zone in range, take the override rows of that date if any, else the rules of that weekday. Convert to UTC intervals.
2. Busy intervals: Google `freeBusy` over all `check_conflicts` calendars (primary if none flagged) ∪ VibeCal `accepted` bookings of the user (excluding the booking being rescheduled), each widened by the `buffer_before`/`buffer_after` of its own event type.
3. Candidate slots start at each working interval's start (per schedule-local date) and step by `slot_interval_minutes ?? duration_minutes`; a slot `[s, s+duration]` must fit inside the interval (or its seamless continuation on the next date).
4. Drop a slot if `[s − buffer_before, s + duration + buffer_after]` overlaps any busy interval, if `s < now + minimum_notice`, or if `s > now + booking_window_days`.
5. Result grouped by the local date of the **requested display time zone**; values are UTC ISO strings, ascending.

Range limit: at most 42 days per request (`from`/`to` are `YYYY-MM-DD` in the display time zone, inclusive). If Google is unreachable, return `503 {error:"calendar_unavailable"}` — never show slots without checking conflicts.

## 6. Google Calendar

Plain `fetch` against Google REST (no `googleapis` package): a small client `apps/api/src/google/google-client.ts` with injectable fetch for tests.

- OAuth: `POST /api/v1/google/connect` (auth) → `{url}`. Scopes `openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly`, `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`. `state` = HMAC-signed (key derived from `BETTER_AUTH_SECRET`) `{userId, nonce, exp(10 min)}`.
- Redirect URI: `${WEB_URL}/api/v1/google/callback` (public route; verifies state and requires a signed-in session of the same `userId`, otherwise `reason=sign_in_required` / `session_mismatch`, so a connect link cannot be planted on another person). Exchanges code, reads email from the id_token/userinfo, upserts `google_connections`, syncs `calendarList` into `google_calendars`, then `302 ${WEB_URL}/settings?google=connected` (or `?google=error&reason=<code>`).
- Refresh the access token when it expires within 60 s. On `invalid_grant` set `status='invalid'`; public pages then say the host is unavailable and the dashboard shows "Reconnect".
- Create booking: `POST calendars/{target}/events?conferenceDataVersion=1&sendUpdates=all` with `id` = `"vc" + hex(sha256(uid))` (deterministic, base32hex), `summary` = `"{eventType.title} – {attendeeName}"` (name without URLs, e-mail addresses, domains and line breaks; `Guest` if nothing is left; same value as `displayName`), `description` = `"Booked with VibeCal.\n\nManage booking: {WEB_URL}/booking/{uid}"` (the invitee's notes never go to Google), `start/end` with `dateTime` (UTC) and `timeZone` = host time zone, `attendees` = `[{email, displayName}]`, `conferenceData.createRequest = {requestId: uid, conferenceSolutionKey: {type: "hangoutsMeet"}}`, `reminders.useDefault = true`. Take `hangoutLink` (fallback: video entry point). If the conference is still `pending`, poll `events.get` up to 2× with 500 ms delay; a failing poll means "no Meet link yet", not a failed booking.
- Reschedule: `PATCH` the same Google event (`start`, `end`, `sendUpdates=all`). Meet link stays.
- Requests: per-request timeout 8 s; a `401` refreshes the access token and repeats only that request. The create `POST` is sent at most twice (network failure or 5xx); a `409` on it means an earlier attempt succeeded and is reconciled with `events.get` of the fixed id. Any failure after the insert may have reached Google deletes that event id best-effort (5 s) before `503 calendar_unavailable`. All Google calls of one booking write share an 18 s budget, well under the web proxy's 30 s.
- Cancel: `DELETE` the event with `sendUpdates=all`. A 404/410 from Google counts as already deleted.
- Disconnect: revoke the refresh token (`https://oauth2.googleapis.com/revoke`), delete the connection. Existing bookings stay.

## 7. REST API (`/api/v1`)

JSON, camelCase. Errors: `{ "error": "<code>", "message": "<human text>", "details"?: any }` with codes `bad_request` (400, validation; `details` = field errors), `captcha_failed` (400, Turnstile check failed), `unauthorized` (401), `forbidden` (403, not an admin), `not_found` (404), `conflict` (409), `slot_unavailable` (409), `calendar_not_connected` (409), `calendar_unavailable` (503), `rate_limited` (429, per-IP request limit), `booking_limit` (429, per-host booking limit).

### Shapes

```ts
User        { id, name, email, username, role: "admin"|"user", timeZone, locale: "de"|"en", timeFormat: 12|24, weekStart: 0|1, googleConnected: boolean }
SignInMethods { password: boolean, google: { available: boolean, linked: boolean, email: string|null } }
AdminUser   { id, name, email, username, role: "admin"|"user", createdAt, hasPassword: boolean, googleSignInLinked: boolean,
              calendarConnected: boolean, upcomingBookings: number }
InstanceSettings { signupOpen: boolean }
EventType   { id, slug, title, description, durationMinutes, slotIntervalMinutes: number|null, bufferBeforeMinutes, bufferAfterMinutes,
              minimumNoticeMinutes, bookingWindowDays, scheduleId: string|null, hidden, position, bookingUrl, createdAt, updatedAt }
Schedule    { id, name, timeZone, isDefault, rules: {weekday, start: "HH:MM", end: "HH:MM"}[],
              overrides: {date: "YYYY-MM-DD", start: "HH:MM"|null, end: "HH:MM"|null}[], createdAt, updatedAt }
Booking     { id, uid, title, startTime, endTime, status: "accepted"|"cancelled", attendee: {name, email, timeZone, locale}, notes,
              eventType: {id, slug, title}|null, meetUrl: string|null, googleEventId: string|null, cancellationReason, cancelledBy,
              rescheduleCount, googleSyncPending: boolean, manageUrl, createdAt, updatedAt }
SlotsResult { timeZone, slots: Record<"YYYY-MM-DD", string[]> }
GoogleStatus{ connected: boolean, status: "active"|"invalid"|null, email: string|null, targetCalendarId: string|null,
              calendars: {id, summary, primary, accessRole, checkConflicts}[] }
ApiToken    { id, name, prefix, createdAt, lastUsedAt }
```
`googleConnected` / `calendarConnected` = active Google Calendar connection (§6), independent of Google sign-in. `SignInMethods.google.available` = Google sign-in is configured; `email` comes from the linked account's id token. `upcomingBookings` = accepted bookings that have not ended.
`bookingUrl` = `${WEB_URL}/{username}/{slug}`, `manageUrl` = `${WEB_URL}/booking/{uid}`. `end: "24:00"` is allowed in rules.

### Authenticated (session or Bearer token)

| Method | Path | Body / query | Response |
| --- | --- | --- | --- |
| GET | `/me` | | `User` |
| PATCH | `/me` | `{name?, username?, timeZone?, locale?, timeFormat?, weekStart?}` | `User` (409 `conflict` on taken username, 400 on reserved) |
| GET | `/me/sign-in-methods` | | `SignInMethods` |
| DELETE | `/me/sign-in-methods/google` | | `SignInMethods` (409 `conflict` without a password; unlinking an unlinked Google is a no-op) |
| GET | `/event-types` | | `{items: EventType[]}` ordered by position, createdAt |
| POST | `/event-types` | `{title, slug?, durationMinutes, …}` (slug from title if absent) | `201 EventType` |
| GET / PATCH / DELETE | `/event-types/:id` | partial fields | `EventType` / `204` |
| GET | `/schedules` | | `{items: Schedule[]}` |
| POST | `/schedules` | `{name, timeZone, isDefault?, rules?, overrides?}` | `201 Schedule` |
| GET / PUT / DELETE | `/schedules/:id` | PUT = full replace `{name, timeZone, isDefault, rules, overrides}` | `Schedule` / `204` (409 when deleting the default or last schedule) |
| GET | `/bookings` | `status=upcoming|past|cancelled` (default upcoming), `limit` (1–100, default 50), `cursor` | `{items: Booking[], nextCursor: string|null}`; upcoming ascending, past/cancelled descending |
| GET | `/bookings/:id` | | `Booking` |
| POST | `/bookings/:id/cancel` | `{reason?}` | `Booking` (cancelledBy `host`) |
| GET | `/slots` | `eventTypeId`, `from`, `to`, `timeZone` | `SlotsResult` |
| GET | `/google` | | `GoogleStatus` |
| POST | `/google/connect` | | `{url}` |
| PATCH | `/google` | `{targetCalendarId?, conflictCalendarIds?: string[]}` | `GoogleStatus` (target must have `owner|writer` access) |
| POST | `/google/sync-calendars` | | `GoogleStatus` |
| DELETE | `/google` | | `204` |
| GET | `/tokens` | | `{items: ApiToken[]}` |
| POST | `/tokens` | `{name}` | `201 {token: string, item: ApiToken}` (plaintext only here) |
| DELETE | `/tokens/:id` | | `204` |

### Admin (session or Bearer token of an `admin`; others `403 forbidden`)

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| GET | `/admin/users` | | `{items: AdminUser[]}` ordered by createdAt |
| POST | `/admin/users` | `{name, email, role?: "admin"\|"user" (default user), password?}` (name 1–120, password 8–128) | `201 AdminUser` (409 `conflict` on a taken email). Works while sign-up is closed; creates username, default schedule and event type through the same Better Auth create hooks as sign-up, in the creating admin's time zone and locale. Without `password` the person signs in with Google using that email (linked automatically). |
| PATCH | `/admin/users/:id` | `{name?, role?}` | `AdminUser` (409 when demoting the last admin) |
| DELETE | `/admin/users/:id` | | `204` (409 for the own account or the last admin). Revokes the user's Google Calendar token best-effort (like `DELETE /google`), then deletes the user; all their data cascades. |
| GET | `/admin/settings` | | `InstanceSettings` |
| PATCH | `/admin/settings` | `{signupOpen: boolean}` | `InstanceSettings` |

### Public (no auth, rate-limited per IP: bookings 10/min, everything else 120/min)

| Method | Path | Response |
| --- | --- | --- |
| GET | `/public/instance` | `{googleSignIn: boolean, signupOpen: boolean}` (`signupOpen` is `true` on an empty instance) |
| GET | `/public/users/:username` | `{user: {name, username, timeZone, locale, available: boolean}, eventTypes: {slug, title, description, durationMinutes}[]}` (hidden types excluded; `available=false` if Google not connected/invalid) |
| GET | `/public/users/:username/event-types/:slug` | `{user: {...}, eventType: {slug, title, description, durationMinutes, bookingWindowDays}}` (hidden types are reachable by direct link) |
| GET | `/public/users/:username/event-types/:slug/slots` | query `from`, `to`, `timeZone`, `rescheduleUid?` → `SlotsResult` |
| POST | `/public/bookings` | `{username, slug, start, name, email, notes?, timeZone, locale?, rescheduleUid?, website?, turnstileToken?}` → `201 PublicBooking` |
| GET | `/public/bookings/:uid` | `PublicBooking` |
| POST | `/public/bookings/:uid/cancel` | `{reason?}` → `PublicBooking` (cancelledBy `attendee`) |

`PublicBooking { uid, title, startTime, endTime, status, meetUrl, host: {name, username, timeZone}, attendee: {name, email, timeZone}, eventType: {slug, title, durationMinutes}|null, cancellationReason, canChange: boolean }` — `canChange` = accepted and start in the future.

Booking rules: `website` is a honeypot: non-empty → `400 bad_request`, nothing written. With `TURNSTILE_SECRET_KEY` set, create and reschedule need a `turnstileToken` that Cloudflare's siteverify accepts, else `400 captcha_failed`. Under a per-user in-process mutex, a new booking (not a reschedule) is refused with `429 booking_limit` when the attendee email (case-insensitive) already has `BOOKING_LIMIT_PER_ATTENDEE` accepted future bookings with this host, or when the host got `BOOKING_LIMIT_PER_HOUR` bookings created in the last 60 minutes (cancelled ones included). Then recompute the slots of that day and require `start` to be one of them, then create the Google event, then insert the row. If Google fails, nothing is stored and the response is `503 calendar_unavailable`. `rescheduleUid`: booking must be accepted, future, same user; updates the same row (new times, `reschedule_count+1`) and patches the Google event; once `reschedule_count` reached `BOOKING_RESCHEDULE_LIMIT` (default 3) → `429 booking_limit`. Cancelled or past bookings cannot be rescheduled or cancelled (409).

## 8. Web (`apps/web`)

Next.js 16 App Router, server components where natural, client fetch via same-origin `/api`. Tailwind v4, shadcn `base-nova` (Base UI: `render={<Link/>}` instead of `asChild`), Geist + Geist Mono, lucide icons, next-themes (light/dark/system). Reuse the structure of `~/Coding/vibe-crm/apps/web` (app sidebar, nav-user, auth forms, theme toggle, `components/ui`). Mobile-first: everything works at 375 px wide.

i18n: `de` and `en` dictionaries split per area (`src/i18n/{de,en}/{common,dashboard,booker}.ts`; `en` is typed against `de`, German in du-form), helpers in `src/i18n/index.ts`, `client.tsx`, `server.ts`. Dashboard uses the user's `locale`. Public pages: `?lang=` > `Accept-Language` > host locale.

Pages:

- `/sign-in`, `/sign-up` (name, email, password, time zone auto-detected from the browser). Both read `GET /v1/public/instance`: "Continue with Google" only when `googleSignIn`; while sign-up is closed `/sign-up` explains that and `/sign-in` hides its sign-up link. `/sign-in?error=SIGNUP_DISABLED` says there is no account for this Google email and to ask an admin; other `error` values show a generic Google sign-in error.
- `/` → `/bookings` when signed in, else `/sign-in`.
- App shell (sidebar: Bookings, Event types, Availability, Settings, and Admin for admins; user menu; mobile bottom nav with the same entries plus "More"):
  - `/bookings` tabs Upcoming / Past / Cancelled. Rows grouped by day: time range, title, attendee, Meet link, cancel (dialog with reason).
  - `/event-types` list (title, duration, slug URL with copy button, hidden toggle), create dialog; `/event-types/[id]` editor (title, slug, description, duration, schedule, advanced: interval, buffers, minimum notice, booking window, hidden), delete.
  - `/availability` schedules list; `/availability/[id]` weekly editor (per weekday toggle + intervals, add/remove interval, copy to other days), time zone select, date overrides (calendar picker → unavailable or custom hours), set as default.
  - `/settings` profile (name, username with public URL preview, time zone, language, 12/24 h, week start), Sign-in methods (password yes/no, Google sign-in linked with its email, "Link Google" via `linkSocial`, "Unlink" only while a password exists), Google Calendar (connect button, connected account, target calendar select, conflict calendars checkboxes, reconnect when invalid, disconnect), API tokens (create shows token once with copy, list, revoke).
  - `/admin` (admins only, guarded server-side; others get the 404 page): users table (mobile: cards) with name, email, username, role, created, password / Google sign-in, calendar connected, upcoming bookings; "Create user" dialog (name, email, role, optional password with the hint that without one the person signs in with Google); role change; delete with confirmation; switch "Allow public registration" with explanation.
  - Empty states and an onboarding banner on `/bookings` and `/event-types` while Google Calendar is not connected (also right after a Google sign-in, which does not connect the calendar).
- Public:
  - `/[username]` profile: avatar initials, name, list of event types (cards with title, duration, description excerpt).
  - `/[username]/[slug]` booker, modeled on the Cal.diy booker (`packages/features/bookings/Booker`): left panel (host, title, duration, "Google Meet", description, time zone select), month calendar (available days marked, prev/next month, respects week start), slot column for the selected day (12/24 h toggle). Selecting a slot shows the form step (name, email, notes, honeypot) with a summary and back button. Success state = redirect to `/booking/[uid]`. Reschedule mode via `?rescheduleUid=` (banner "Rescheduling …"). Desktop: three columns; mobile: stacked steps.
  - `/booking/[uid]` confirmation and manage page: status, what/when (in invitee time zone with tz label), Meet link button, "Invitation sent to {email} by Google Calendar", buttons Reschedule and Cancel (dialog with reason). Cancelled state shows reason.
  - Unknown user/slug → 404 page. Host without Google → friendly "not bookable right now".
- Footer on public pages: "Powered by VibeCal" link to the GitHub repo, plus `NEXT_PUBLIC_IMPRINT_URL` / `NEXT_PUBLIC_PRIVACY_URL` links if set.
- Optional OpenPanel at `https://openpanel.vibelabs.to/api`: only manual screen views of explicitly approved, non-personal public pages. No current route qualifies. Never include auth, redirects, calendars, bookings, usernames, slugs, queries, fragments, referrers, form data or identity. Respect browser opt-outs. No automatic capture or replay.
- Optional Cloudflare Turnstile: with `NEXT_PUBLIC_TURNSTILE_SITE_KEY` set at build time, the booking form loads `https://challenges.cloudflare.com/turnstile/v0/api.js` and renders the widget; submit waits for a token. Without it nothing is loaded.

## 9. CLI (`apps/cli`, bin `vibecal`)

Plain ESM, zero runtime dependencies, Node >= 22. Mirror `~/Coding/vibe-crm/apps/cli` (contexts, token storage, doctor, errors, `--json`).

- Config: global `~/.config/vibecal/config.json` (0600, dir 0700), local `./.vibecal/config.json`. Selection order: `--context`/`--instance` (mutually exclusive) > `VIBECAL_INSTANCE` > local > global. Token: `VIBECAL_TOKEN` env > stored token of the context.
- Instance URL is the web origin; the CLI calls `${url}/api/v1/...` with `Authorization: Bearer`.
- Output: human-readable tables by default, `--json` prints exactly the API JSON (or `{error,message}` on failure, exit code 1; usage errors exit 2).
- Commands:
  - `context add <name> --url <url> [--scope local|global]`, `context use <name> [--scope]`, `context list`, `context remove <name>`
  - `auth login [--context <n>] --token-stdin`, `auth logout`, `auth status`
  - `health`, `doctor` (selection, token source, health, auth, google status)
  - `me`, `me update [--name] [--username] [--timezone] [--locale de|en] [--time-format 12|24] [--week-start 0|1]`
  - `event-types list|get <id|slug>|create|update <id|slug>|delete <id|slug>` with `--title --slug --description --duration --interval --buffer-before --buffer-after --min-notice --window-days --schedule <id> --hidden/--no-hidden`
  - `schedules list|get|create --name --timezone [--default]|delete`, `schedules set-hours <id> [--mon 09:00-12:00,13:00-17:00] … [--sun off]` (only given days change), `schedules set-timezone <id> <tz>`, `schedules set-default <id>`, `schedules override <id> --date YYYY-MM-DD (--unavailable | --hours 10:00-12:00[,…])`, `schedules clear-override <id> --date YYYY-MM-DD`
  - `slots <event-type id|slug> [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--timezone]` (default today … +7 days, user time zone)
  - `bookings list [--status upcoming|past|cancelled] [--limit] [--all]`, `bookings get <id|uid>`, `bookings cancel <id> [--reason]`, `bookings create --event <slug> --start <ISO> --name <n> --email <e> [--notes] [--timezone]` (uses the public booking endpoint with the own username), `bookings reschedule <uid> --start <ISO>`
  - `google status`, `google connect` (prints the OAuth URL), `google calendars`, `google set [--target <calendarId>] [--conflicts id1,id2]`, `google sync`, `google disconnect --yes`
  - `tokens list`, `tokens create --name <n>` (prints token once), `tokens revoke <id> --yes`
  - `admin users list`, `admin users create --name <n> --email <e> [--role admin|user] [--password-stdin]`, `admin users update <id|email> [--name] [--role admin|user]`, `admin users delete <id|email> --yes`, `admin settings get`, `admin settings set --signup open|closed` (admin token required)
  - `help [command]`, `commands --json` (machine-readable command spec for agents)
- `apps/cli/README.md` documents every command; `npm run check` validates syntax and runs `node --test`.

## 10. Configuration

API env: `NODE_ENV`, `HOST` (default `0.0.0.0`, dev `localhost`), `PORT` (3140), `DATABASE_PATH`, `WEB_URL`, `BETTER_AUTH_SECRET` (≥ 32 chars), `BETTER_AUTH_URL` (= `WEB_URL`), `ENCRYPTION_KEY` (32 bytes base64), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_DISABLE_SIGNUP` (only the initial value of the `signupOpen` instance setting while no `instance_settings` row exists; `true` = closed), `CLIENT_IP_HEADER` (optional, lower-cased header name such as `cf-connecting-ip` or `x-real-ip`; default: rightmost untrusted `X-Forwarded-For` hop from Express `trust proxy` = loopback/link-local/private), `BOOKING_LIMIT_PER_ATTENDEE` (default 3), `BOOKING_LIMIT_PER_HOUR` (default 20), `BOOKING_RESCHEDULE_LIMIT` (default 3), `TURNSTILE_SECRET_KEY` (optional), `GOOGLE_MODE` (`http` default | `fake`; `fake` = in-memory Google client for local development and tests: empty free/busy except fake bookings, events get `https://meet.google.com/fake-xxxx-xxx` links, OAuth connect completes instantly with `fake@example.com`; the API refuses to start with `fake` unless `NODE_ENV` is `development` or `test`). Startup fails fast with a clear message when a required value is missing in production. `WEB_URL` must be `https://` in production (`http://` only on `localhost`/`127.0.0.1`/`[::1]` outside production), and `BETTER_AUTH_URL` must equal `WEB_URL`.

Client IP: one rule for every per-IP limit. The API resolves the IP once per request (from `CLIENT_IP_HEADER` if set and a valid IP, else Express `req.ip`) into the request header `x-vibecal-client-ip`, overwriting any client value; the Nest throttler, Better Auth (`advanced.ipAddress.ipAddressHeaders`) and the Turnstile check read only that. The web's server-side API client forwards the same header (`CLIENT_IP_HEADER`, else `X-Forwarded-For`).

Web env: `API_URL` (build + runtime, internal), `NEXT_PUBLIC_WEB_URL` (build), `CLIENT_IP_HEADER` (runtime, same value as the API), optional `NEXT_PUBLIC_IMPRINT_URL`, `NEXT_PUBLIC_PRIVACY_URL`, `NEXT_PUBLIC_OPENPANEL_CLIENT_ID`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (build).

`.env.example` at the root lists all of them with placeholders. Real values live in `.env` files that are gitignored.

## 11. Deploy

`docker-compose.yaml` (root): service `api` (build `apps/api/Dockerfile`, context `.`, volume `vibecal-data:/data`, healthcheck `/api/health`), service `web` (build `apps/web/Dockerfile`, build args `API_URL=http://api:3140`, `NEXT_PUBLIC_*`; healthcheck `GET 127.0.0.1:3000/health`, a static web route that does not call the API; depends on healthy api). Only `web` is exposed (port 3000). Images run as non-root, `node:22-alpine` based, with a working healthcheck binary.

Production: Coolify (Docker Compose build pack), domain `https://cal.vibelabs.to` on service `web`, server hetzner1. One API replica only (SQLite + in-process booking mutex).

## 12. Quality gates

Root scripts: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` across all three apps. Required tests: admin roles and sign-up gate (first user admin, gate open/closed, admin create while closed, 403 for non-admins, last-admin protection, delete cascade, migration promotion, Google sign-up gate and linking with mocked Google token endpoint), slot engine (DST in `Europe/Berlin` on 2026-03-29 and 2026-10-25, overrides, buffers, minimum notice, booking window, display time zone grouping, interval stepping), crypto round trip, Google client with mocked fetch (create with Meet, pending conference poll, refresh, invalid_grant), booking service (double-booking rejected, reschedule, cancel, tenant isolation), API e2e with supertest for auth + tokens + event types + schedules + public flow (Google mocked), CLI argument parsing and output.

## 13. Decisions made during implementation

Ambiguities resolved while building v1. They are as binding as the sections above.

### Schedules and event types

- `PUT /schedules/:id` with `isDefault: false` on the current default schedule → `409 conflict`. The default moves by sending `isDefault: true` for another schedule, which unsets the old default in the same transaction. The first schedule of a user always becomes the default.
- An unknown or foreign `scheduleId` in an event-type body (`POST`/`PATCH /event-types`) → `400 bad_request` with `details.scheduleId`.
- An override row with neither `start` nor `end` (both `null` or absent) = unavailable all day. Only one of the two → `400` (`details["overrides.N"]`). An unavailable row cannot be combined with hour rows on the same date.
- Limits: schedule names and event-type titles 1–120 characters, token names 1–100 (all trimmed), at most 200 rules and 1000 overrides per schedule, event-type `position` 0–1,000,000.
- Order: schedules are listed by `createdAt` (ascending), API tokens newest first.

### Slots

- Days without slots are omitted from `slots` (no empty arrays).
- Touching or overlapping working intervals of one schedule-local date are merged before slots are generated, so a slot may span `12:00–13:00` + `13:00–17:00`. Each date's slot grid starts at that date's own interval starts, so the slots of a date never depend on the requested `from`/`to`. A slot may still run past local midnight when the next date's interval continues seamlessly (`22:00–24:00` + `00:00–02:00`).
- `timeZone` of `GET /slots` and `GET /public/.../slots` is optional and defaults to the user's (authenticated) or the host's (public) time zone. `POST /public/bookings` requires `timeZone` (the attendee's).
- Slots require an active Google connection: otherwise `409 calendar_not_connected` (public: the host shows as unavailable).

### Bookings

- `status=upcoming` = accepted and not yet ended (`end_time > now`), `past` = accepted and ended, `cancelled` = cancelled. `cursor` is opaque (keyset on start time and id); an invalid cursor → `400`.
- `GET /bookings/:id` and `POST /bookings/:id/cancel` also accept the booking's `uid`.
- Reschedule (`POST /public/bookings` with `rescheduleUid`): the booking must belong to the same host (else `404`) and to the same event type (else `400`; a booking whose event type was deleted may move to any event type of the host). It changes only start, end and `reschedule_count` (plus the Google ids if the event had to be recreated). The booking's own current time is not counted as busy, neither in VibeCal nor in Google free/busy. If the Google event was deleted in Google (404/410), a new event is created with id and Meet `requestId` derived from `{uid}-r{reschedule_count+1}`; it gets a new Meet link, but an existing `meet_url` is never replaced by `null`. The response is `201 PublicBooking`, like a new booking.
- Cancel without a usable Google connection (none or `invalid`) still cancels the booking, without deleting a Google event, and sets `googleSyncPending: true`; the dashboard row then says the Google event was not removed. A Google outage during cancel → `503 calendar_unavailable` and nothing changes.
- Booking limits (`429 booking_limit`) count only rows of the host: accepted bookings with `start_time > now` for the attendee limit, all rows with `created_at` in the last hour for the hourly limit. Reschedules are not limited by them (they are still rate-limited per IP and need Turnstile when enabled).
- The invitee's notes are stored and shown to the host (dashboard, API, CLI) but never sent to Google.

### Google

- `GoogleStatus.connected` is `true` whenever a connection row exists; `status` says `active` or `invalid`. The public `available` flag and `/me.googleConnected` are `true` only for an `active` connection.
- The target calendar is stored as the primary calendar's real id (e.g. the account email), not the literal `primary`, once the calendar list is synced. If the target disappears or loses owner/writer access on a sync, it falls back to the primary calendar.
- Stored tokens that cannot be decrypted (e.g. changed `ENCRYPTION_KEY`) mark the connection `invalid`, like `invalid_grant`.
- Free/busy: a `notFound` error for a single calendar is ignored (that calendar contributes no busy times); any other free/busy error → `503 calendar_unavailable`.
- Free/busy answers are cached in memory for 60 s per host and window (slots pages). The cache is dropped on every Google event write (create, patch, recreate, delete), on `PATCH /google`, `sync-calendars`, connect, disconnect and when a connection turns `invalid`. The slot check inside a booking write always asks Google fresh.
- `POST /google/connect` without configured OAuth client → `503 calendar_unavailable`.
- Callback failure reasons (`/settings?google=error&reason=<code>`): `invalid_state` (missing, forged or expired state, or the user no longer exists), `sign_in_required` (no session), `session_mismatch` (signed in as another user), `access_denied` (consent declined), `oauth_error` (any other `error` from Google), `missing_code`, `missing_scope` (calendar scopes not granted), `no_refresh_token` (Google returned none and no reusable token of the same account exists), `exchange_failed` (token exchange, userinfo or calendar list failed), `not_configured` (no OAuth client).

### CLI

- Commands that wrap a `204` print `{"deleted":true,"id":"…"}` (event types, schedules, admin users), `{"revoked":true,"id":"…"}` (tokens) and `{"disconnected":true}` (Google) with `--json`.
- `--start` accepts ISO-8601 with offset (`…Z`, `…+01:00`) or a local `YYYY-MM-DDTHH:MM`, interpreted in `--timezone` (default: the profile time zone).
- `--from` / `--to` accept `YYYY-MM-DD`, `today`, `tomorrow` and `+N` (days from today in the user's time zone).
- `default` works wherever a schedule id is expected.
- `admin users update|delete` accept an id or an email (case-insensitive, resolved via `admin users list`). Passwords are only read from stdin (`--password-stdin`), never from a flag.
- Destructive commands (`event-types delete`, `schedules delete`, `bookings cancel`, `google disconnect`, `tokens revoke`, `admin users delete`) need `--yes` when stdin/stderr is not a TTY; without it they exit `2` before sending any request.
