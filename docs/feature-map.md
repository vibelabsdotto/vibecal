# Feature map VibeCal

Shared vocabulary for runtime verification. A feature counts as done when its acceptance check has been shown against the running local app (screenshot, CLI output or HTTP status), not when typecheck and tests pass. Binding behaviour is in [`CONTRACT.md`](CONTRACT.md); this file says where each feature lives and how to prove it works.

Derived from `apps/web/src/app`, `apps/web/src/components`, the controllers in `apps/api/src` and `apps/cli/lib/commands`. When you add a route, tab, controller or CLI group, update this file in the same change.

## Website analytics

With and without a dummy NEXT_PUBLIC_OPENPANEL_CLIENT_ID, navigate sign-in → sign-up → sign-in and visit fake username, slug and booking URLs with queries. Expect zero OpenPanel requests. The web analytics tests exercise synthetic eligible paths with a mocked transport.

## Local setup for verification

```sh
cp .env.example .env           # once; set GOOGLE_MODE=fake, keep NODE_ENV=development
npm run dev:api                # http://localhost:3140
npm run dev:web                # http://localhost:3040  (always test through this origin)
```

- **`GOOGLE_MODE=fake`**: Google is an in-memory fake inside the API process. "Connect with Google" redirects straight to the callback and connects `fake@example.com` with three calendars (primary `fake@example.com` owner, `Team` writer, `Holidays` reader). Free/busy is empty apart from events created through the fake; events get `https://meet.google.com/fake-…` links. No real email or calendar event is ever created. The fake's state lives in memory: after an API restart the connection row remains, but earlier fake events are gone.
- Without real `BETTER_AUTH_SECRET` / `ENCRYPTION_KEY` in `.env`, an API restart ends all sessions and makes the stored Google tokens unreadable (connection turns `invalid`, reconnect in Settings).
- **Session** below means signed in on the web (`/sign-up` creates a user; on an empty database sign-up is always allowed). **Token** means CLI access with a `vcal_…` token from Settings → API tokens:

```sh
export VIBECAL_INSTANCE=http://localhost:3040
export VIBECAL_TOKEN=vcal_…          # from Settings → API tokens, never paste into commits or chat
node apps/cli/bin/vibecal.js doctor
```

- **Ready host** means: signed-up user, Google connected (fake), default schedule and event type `30min` present (created on sign-up).

All dashboard routes redirect to `/sign-in` without a session. Every dashboard screen must work at 375 px width (bottom navigation instead of sidebar) and in light and dark mode; German and English come from the user's locale (Settings → Profile → Language).

## Web: auth and shell

| Feature | Where | Access | Acceptance |
| --- | --- | --- | --- |
| Sign up | `/sign-up`, `app/(auth)/sign-up/page.tsx`, `components/auth-forms.tsx`; Better Auth `POST /api/auth/sign-up/email`, hooks in `apps/api/src/auth/auth.ts` | open | New user lands on `/bookings`; `vibecal me --json` shows `username` derived from the email local part and `timeZone` from the browser; `/availability` lists "Working hours" (Mon–Fri 09:00–17:00, Default) and `/event-types` lists "30 Minute Meeting" `/<username>/30min` |
| Sign-up closed | same, `/sign-up` closed state; setting in `/admin` | open | With registration closed (Admin switch off, or `AUTH_DISABLE_SIGNUP=true` while never saved) and at least one user, `/sign-up` says "Sign-up closed", `/sign-in` has no sign-up link and `POST /api/auth/sign-up/email` answers 403 `SIGNUP_DISABLED`; on an empty DB sign-up still succeeds and the first user is admin |
| Continue with Google | `/sign-in`, `/sign-up` (`GoogleSignIn` in `auth-forms.tsx`); Better Auth `/api/auth/sign-in/social`, `/api/auth/callback/google` | open | Button only when `GET /api/v1/public/instance` says `googleSignIn: true`; consent screen asks only for name/email; an existing user with the same email lands on `/bookings` in their account (linked); an unknown email while registration is closed lands on `/sign-in?error=SIGNUP_DISABLED` with "No account for this Google email. Ask an admin to create one." Needs `${WEB_URL}/api/auth/callback/google` registered in Google Cloud (else `redirect_uri_mismatch`) |
| Sign in / sign out | `/sign-in`, user menu `components/nav-user.tsx` | open / session | Wrong password shows an error; correct one lands on `/bookings`; sign out returns to `/sign-in` |
| Root redirect | `/`, `app/page.tsx` | any | With session → `/bookings`, without → `/sign-in` |
| App shell | `app/(app)/layout.tsx`, `components/app-sidebar.tsx`, `components/bottom-nav.tsx`, `components/app-nav.ts`, `components/theme-toggle.tsx` | session | Sidebar shows Bookings, Event types, Availability, Settings (plus Admin for admins); at 375 px a bottom nav replaces it; theme toggle switches light/dark |
| Onboarding banner | `components/dashboard/onboarding-banner.tsx` on `/bookings` and `/event-types` | session | Shown ("Connect your Google Calendar … Connect in Settings") while `/me.googleConnected` is false, also right after a Google sign-in; gone after connecting |

## Web: dashboard

| Feature | Where | API | Acceptance |
| --- | --- | --- | --- |
| Bookings list with tabs Upcoming / Past / Cancelled | `/bookings`, `components/dashboard/bookings/bookings-view.tsx` | `GET /v1/bookings?status=` | After booking a slot on the public page, it appears under Upcoming grouped by day (Today / Tomorrow / date), with time range in the user's time zone, attendee, notes, "Join Meet"; counts match `vibecal bookings list --json` |
| Cancel booking as host | cancel dialog in `bookings-view.tsx` | `POST /v1/bookings/:id/cancel` | Cancel with a reason → row moves to Cancelled with "Cancelled by you" and the reason; `/booking/<uid>` shows the cancelled state; cancelled while Google is disconnected → the row says "Google event was not removed …" (`googleSyncPending: true`) |
| Event types list | `/event-types`, `components/dashboard/event-types/event-types-list.tsx` | `GET /v1/event-types`, `PATCH /v1/event-types/:id` | Each row shows title, duration, `/<username>/<slug>`, copy and open buttons; the hidden toggle persists after reload and removes the type from `/<username>` (still bookable by direct link) |
| Create event type | `create-event-type-dialog.tsx`, `slug-input.tsx` | `POST /v1/event-types` | "New event type" with title and duration creates it; slug comes from the title unless edited; duplicate slug shows a conflict error |
| Edit / delete event type | `/event-types/[id]`, `event-type-editor.tsx` | `GET/PATCH/DELETE /v1/event-types/:id` | Change duration, interval, buffers, minimum notice, booking window, schedule, hidden → reload keeps values and `vibecal event-types get <slug> --json` matches; slots on the booker change accordingly; delete removes it (existing bookings stay) |
| Schedules list | `/availability`, `components/dashboard/availability/schedule-list.tsx` | `GET/POST /v1/schedules`, `PUT /v1/schedules/:id` | "New schedule" creates one with Mon–Fri hours; "Set as default" moves the Default badge; the default and the last schedule cannot be deleted |
| Weekly hours editor | `/availability/[id]`, `schedule-editor.tsx`, `weekly-editor.tsx`, `day-intervals.tsx` | `PUT /v1/schedules/:id` | Toggle a day off, add a second interval, "Copy times to…" other days, change time zone, save → reload keeps it; overlapping intervals are rejected with a field error; booker slots follow the new hours |
| Date overrides | `date-overrides.tsx` | `PUT /v1/schedules/:id` | "Add an override" → pick dates → "Unavailable on these days" or custom hours → listed under Date overrides; the booker shows no slots (or only those hours) on those dates |
| Profile settings | `/settings`, `components/dashboard/settings/profile-card.tsx` | `PATCH /v1/me` | Name, username (public URL preview), time zone, language, 12/24 h, week start save and survive reload; a taken username shows "This username is already taken."; language switch changes the dashboard language |
| Sign-in methods | `/settings#sign-in`, `sign-in-card.tsx` | `GET /v1/me/sign-in-methods`, `DELETE /v1/me/sign-in-methods/google`, Better Auth `/api/auth/link-social` | Shows Password set / not set and Google "Linked to <email>" or "Link Google"; linking returns to `/settings?signin=linked` with a toast (another email → error toast); Unlink only appears with a password and is refused by the API (409) without one |
| Admin | `/admin`, `app/(app)/admin/page.tsx`, `components/dashboard/admin/admin-view.tsx` | `GET/POST /v1/admin/users`, `PATCH/DELETE /v1/admin/users/:id`, `GET/PATCH /v1/admin/settings` | Admins only (others get the 404 page; non-admin API calls 403 `forbidden`). Table at ≥768 px, cards at 375 px with name, email, username, role select, sign-in badges, calendar, upcoming bookings, created; "Create user" with name, email, role, optional password creates the account with `30min` and working hours even while registration is closed; demoting the last admin shows the conflict error; delete asks for confirmation and removes the account; the "Allow public registration" switch persists after reload and controls `/sign-up` |
| Google Calendar card | `google-card.tsx` | `GET/PATCH/DELETE /v1/google`, `POST /v1/google/connect`, `POST /v1/google/sync-calendars` | Not connected: "Connect with Google" → (fake) back on `/settings?google=connected` with a success toast, "Connected as fake@example.com"; target calendar select offers only owner/writer calendars; conflict checkboxes persist; Disconnect removes the connection and the onboarding banner returns; an `invalid` connection shows Reconnect |
| Google connect errors | `/settings?google=error&reason=<code>` | `GET /api/v1/google/callback` | Opening the callback with a bad state (`/api/v1/google/callback?state=x&code=y`) redirects to `?google=error&reason=invalid_state` and shows the error toast with the reason |
| API tokens | `tokens-card.tsx` | `GET/POST/DELETE /v1/tokens` | Create shows the `vcal_…` token once with copy; the list shows name, prefix, created, last used (never the token); revoke removes it and the CLI gets `401` with it |

## Web: public pages

Public pages may be framed (`Content-Security-Policy: frame-ancestors *`); all other routes send `X-Frame-Options: DENY`. Check with `curl -sI http://localhost:3040/<username>` and `curl -sI http://localhost:3040/settings`.

| Feature | Where | API | Acceptance |
| --- | --- | --- | --- |
| Profile page | `/[username]`, `app/(public)/[username]/page.tsx`, `components/booker/profile-view.tsx` | `GET /v1/public/users/:username` | Shows initials avatar, name and the visible event types (title, duration, description excerpt); hidden types are missing; unknown username → 404 page |
| Host not bookable | same and booker | `available: false` | With Google disconnected or `invalid`, profile and booker show "Not bookable right now" instead of slots |
| Booker | `/[username]/[slug]`, `components/booker/booker.tsx`, `month-calendar.tsx`, `time-slots.tsx`, `timezone-select.tsx`, `event-meta.tsx` | `GET /v1/public/users/:username/event-types/:slug` and `/slots` | Desktop 3 columns (host/title/duration/"Google Meet"/time zone, month calendar with available days marked, slot list with 12h/24h toggle); 375 px shows stacked steps; changing time zone shifts slot labels; week start follows the host; `?lang=en` switches language |
| Booking form | `components/booker/booking-form.tsx` | `POST /v1/public/bookings` | Pick a slot → form with summary, name, email, notes, back button; invalid email shows a field error; submit redirects to `/booking/<uid>`; booking the same slot again from a second tab shows the slot-taken message (409 `slot_unavailable`); more than 10 booking requests per minute from one IP → 429 message; a 4th upcoming booking with the same email (or the 21st booking of the host within an hour) → 429 `booking_limit` message; with `NEXT_PUBLIC_TURNSTILE_SITE_KEY` set the Turnstile widget appears and submit waits for it, without it no request to `challenges.cloudflare.com` is made; the Google event (fake: `FakeGoogleClient.events`) has the fixed description "Booked with VibeCal. Manage booking: …" without the notes |
| Confirmation and manage page | `/booking/[uid]`, `app/(public)/booking/[uid]/page.tsx`, `components/booker/booking-view.tsx` | `GET /v1/public/bookings/:uid` | Shows what, when (invitee time zone with label, toggle to host time), who, "Join Google Meet" with the (fake) Meet link, "Google Calendar sent the invitation to …", Reschedule and Cancel; unknown uid → 404 |
| Cancel as invitee | cancel dialog on `/booking/[uid]` | `POST /v1/public/bookings/:uid/cancel` | Cancel with reason → page shows cancelled state with the reason; the host's `/bookings` lists it under Cancelled "Cancelled by guest"; cancelling again is impossible (no buttons; API 409) |
| Reschedule as invitee | Reschedule → `/[username]/[slug]?rescheduleUid=<uid>` | `POST /v1/public/bookings` with `rescheduleUid` | Banner "Rescheduling …"; the booking's own current slot is offered as free; confirm → back on `/booking/<uid>` with new time, same uid and Meet link; host list shows "Rescheduled once" |
| Footer | `components/public-footer.tsx` | | "Powered by VibeCal" links to the GitHub repo; imprint/privacy links appear only when `NEXT_PUBLIC_IMPRINT_URL` / `NEXT_PUBLIC_PRIVACY_URL` were set at build time |
| Health | `/health` (web, `app/health/route.ts`), `/api/health` (API) | | Both 200; API body `{"ok":true,"db":true}` |

## API (`apps/api`, prefix `/api/v1`)

Same contract as web and CLI ([`CONTRACT.md`](CONTRACT.md) §7, decisions in §13). Acceptance: the endpoint answers with the documented status and shape through `http://localhost:3040/api/...`, and writes read back exactly. `npm test --workspace apps/api` runs the e2e suites with a mocked Google.

| Area | Controller | Access |
| --- | --- | --- |
| Profile | `users/users.controller.ts` (`/me`, `/me/sign-in-methods`) | session or token |
| Admin | `admin/admin.controller.ts` (`/admin/users`, `/admin/settings`) | session or token of an admin, else 403 |
| Event types | `event-types/event-types.controller.ts` | session or token |
| Schedules | `schedules/schedules.controller.ts` | session or token |
| Slots | `availability/availability.controller.ts` (`/slots`) | session or token |
| Bookings (host) | `bookings/bookings.controller.ts` | session or token |
| Google | `google/google.controller.ts` (`/google`, `/google/callback` public but needs the session of the state's user) | session or token |
| API tokens | `tokens/tokens.controller.ts` | session or token |
| Public booking API | `public/public.controller.ts` (`/public/...`, incl. `/public/instance`) | open, rate-limited per IP |
| Auth | Better Auth at `/api/auth/*` (email + password, Google), `auth/auth.ts`, sign-up gate and first-admin hooks | open |
| Health | `health.controller.ts` (`/api/health`) | open, not rate-limited |

## CLI (`apps/cli`, command `vibecal`)

Run as `node apps/cli/bin/vibecal.js …` with `VIBECAL_INSTANCE=http://localhost:3040` and `VIBECAL_TOKEN`. Every command supports `--json`; exit 0 ok, 1 API/connection error, 2 usage error. Never point a verification run at a production instance.

| Group | Files | Acceptance |
| --- | --- | --- |
| Meta: `help`, `commands --json` | `lib/commands/00-meta.mjs`, `lib/registry.mjs` | `commands --json` lists every command with usage, example and flags |
| Contexts: `context add/use/list/remove` | `10-context.mjs`, `lib/config.mjs` | `context add local --url http://localhost:3040 --scope local` writes `./.vibecal/config.json` (0600) and `context list` marks it current |
| Auth: `auth login --token-stdin`, `auth logout`, `auth status` | `20-auth.mjs`, `lib/token-input.mjs` | `printf %s "$VIBECAL_TOKEN" \| vibecal auth login --token-stdin` verifies via `/me` and stores the token; `auth status` exit 0; a revoked token → exit 1 `unauthorized` |
| Health: `health`, `doctor` | `30-health.mjs` | `doctor --json` reports selection, token source, health, auth and Google status; stopping the API makes `health` exit 1 `connection_error` |
| Profile: `me`, `me update` | `40-me.mjs` | `me update --time-format 12` is visible on `/settings` after reload |
| Event types: `event-types list/get/create/update/delete` | `50-event-types.mjs` | `event-types create --title "Intro call" --duration 20 --slug intro` appears on `/event-types` and `/<username>`; `delete intro` without TTY and without `--yes` → exit 2 before any request; with `--yes --json` → `{"deleted":true,"id":…}` |
| Schedules: `schedules list/get/create/delete/set-hours/set-timezone/set-default/override/clear-override` | `60-schedules.mjs`, `lib/hours.mjs` | `schedules set-hours default --fri 09:00-13:00` changes only Friday in `/availability/<id>`; `schedules override default --date <d> --unavailable` removes that day's slots in the booker |
| Slots: `slots <id\|slug>` | `70-slots.mjs` | `slots 30min --from tomorrow --to +7` lists the same times as the booker for the same time zone |
| Bookings: `bookings list/get/create/reschedule/cancel` | `80-bookings.mjs`, `lib/time.mjs` | `bookings create --event 30min --start <slot> --name Test --email test@example.com` appears in `/bookings` with a fake Meet link; `reschedule <uid> --start <other slot>` moves it (reschedule count 1); `cancel <uid> --reason x --yes` moves it to Cancelled |
| Google: `google status/connect/calendars/set/sync/disconnect` | `90-google.mjs` | `google connect` prints the URL (fake: the callback URL; open it in a browser signed in as the same user); `google set --conflicts none` and `google calendars` match the Settings card; `disconnect --yes --json` → `{"disconnected":true}` |
| Tokens: `tokens list/create/revoke` | `95-tokens.mjs` | `tokens create --name ci` prints the token once; `tokens revoke <id> --yes --json` → `{"revoked":true,"id":…}` and the token stops working |
| Admin: `admin users list/create/update/delete`, `admin settings get/set` | `97-admin.mjs`, `lib/token-input.mjs` | With an admin token `admin users list --json` matches `/admin`; `admin users create --name X --email x@example.com` appears there; `admin settings set --signup closed` flips the switch; with a non-admin token every admin command exits 1 `forbidden`; `admin users delete <email>` without TTY and `--yes` exits 2 before any request |

`npm run check --workspace apps/cli` runs the CLI tests against an in-memory fake API (`apps/cli/test/fake-api.mjs`); it also fails when a command is missing from `apps/cli/README.md` or `llms.txt`.

## Agent skill

| Feature | Where | Acceptance |
| --- | --- | --- |
| Operate an instance via CLI | `skills/vibecal/SKILL.md` | Every command and flag the skill uses exists in `vibecal commands --json` |
