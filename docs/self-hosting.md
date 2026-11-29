# Self-hosting VibeCal

This guide takes a VibeCal instance from zero to production: host requirements, the Google Cloud project, every environment variable, the first start, Coolify, backups and upgrades. The VibeLabs instance runs this way at `https://cal.vibelabs.to`.

## Requirements

| Component | Requirement |
| --- | --- |
| Host | One Linux host with Docker and the Compose plugin |
| HTTPS | A reverse proxy (Caddy, Traefik, nginx, Coolify) that terminates TLS for your domain and forwards to the `web` service on port 3000 |
| Storage | A persistent local volume for SQLite (`vibecal-data`, mounted at `/data` in `api`) |
| Google | A Google Cloud project with the Calendar API and a Web OAuth client (see below) |

Run **exactly one API replica**. Data lives in a single SQLite file, and double bookings are prevented by an in-process lock per host, so a second replica, a second host or a network file system (NFS, SMB) breaks both. Do not scale `api` horizontally.

The stack has two services. Only `web` is exposed. It serves the dashboard and the public pages and rewrites `/api/*` to the internal `api` service (`http://api:3140`), so the browser, Google OAuth and the CLI only ever talk to one origin (`WEB_URL`).

```
browser / CLI / Google ──HTTPS──▶ reverse proxy ──▶ web :3000 ──/api/*──▶ api :3140 ──▶ /data/vibecal.sqlite
```

## Google Cloud setup

VibeCal needs a Google OAuth client so each host can connect their Google Calendar. The same client also powers "Continue with Google" on the sign-in page (scopes `openid email profile` only). One OAuth client serves all users of an instance. Below, `${WEB_URL}` is your public origin, for example `https://cal.example.com`, with no trailing slash.

1. **Create a project.** In the [Google Cloud console](https://console.cloud.google.com/), create a new project, for example `vibecal`.
2. **Enable the Google Calendar API.** *APIs & Services → Library → Google Calendar API → Enable.*
3. **Branding.** *Google Auth Platform → Branding:* app name, user support email, logo (optional), and under *App domain* the application home page (`${WEB_URL}` or your website), privacy policy URL and terms of service URL. Under *Authorized domains* add the registrable domain of `WEB_URL` (for `https://cal.example.com` that is `example.com`). Add a developer contact email.
4. **Audience.** *Google Auth Platform → Audience:* user type **External** (unless every host is in your Google Workspace, then Internal is fine).
5. **Data access.** *Google Auth Platform → Data Access → Add or remove scopes*, add:
   - `openid`
   - `.../auth/userinfo.email` (VibeCal requests it as `email`; it reads the address of the connected account)
   - `.../auth/calendar.events` (create, move and delete the booking events with Meet)
   - `.../auth/calendar.readonly` (calendar list and free/busy for conflict checking)

   The callback rejects a connection that did not grant both calendar scopes (`reason=missing_scope`).
6. **Publish to production.** *Audience → Publishing status → Publish app* so the status is **In production**.
   - While the app is in **Testing**, Google lets only listed test users connect and **expires refresh tokens after 7 days**. The connection then turns `invalid`, booking pages say the host is not bookable, and the host has to reconnect every week. Do not run a real instance in Testing.
   - An app in production that Google has **not verified** works, but users see an "unverified app" warning on the consent screen and the app is capped at **100 users**. That is fine for a personal or small team instance. `calendar.events` and `calendar.readonly` are sensitive scopes; to remove the warning, submit the app for verification.
7. **Create the OAuth client.** *Google Auth Platform → Clients → Create client*, application type **Web application**:
   - Authorized JavaScript origins: `${WEB_URL}`
   - Authorized redirect URIs: `${WEB_URL}/api/v1/google/callback` (calendar connection) and `${WEB_URL}/api/auth/callback/google` (Google sign-in)

   Copy the client ID and client secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. For local development with real Google, create a second client (or add to the same one) with `http://localhost:3040`, `http://localhost:3040/api/v1/google/callback` and `http://localhost:3040/api/auth/callback/google`. A missing sign-in redirect URI shows up as `redirect_uri_mismatch` on Google's page.

Google sign-in is offered automatically when both values are set. It only identifies the person; it never connects the calendar, which stays the separate step under **Settings → Google Calendar**. A Google sign-in links automatically to an existing account with the same email only if that account was created by an admin or is an admin; self-registered password accounts link Google themselves under **Settings → Sign-in methods** (this prevents pre-registering someone else's address).

VibeCal asks for offline access with `prompt=consent`, so Google issues a refresh token on every connect. Tokens are stored encrypted with `ENCRYPTION_KEY`.

## Configuration

`docker-compose.yaml` reads a `.env` file next to it (or the environment of your platform). Values marked **build** are baked into the web image at `docker compose build` time; changing them requires a rebuild, not just a restart. The full template with comments is [`.env.example`](../.env.example).

### API (`api` service, runtime)

| Variable | Required in production | Meaning |
| --- | --- | --- |
| `WEB_URL` | yes | Public web origin, e.g. `https://cal.example.com`; must be `https://` in production. Used for CORS, Better Auth, booking and manage links, Google event descriptions and the OAuth redirect URI. Compose also passes it to the web build as `NEXT_PUBLIC_WEB_URL`. |
| `BETTER_AUTH_SECRET` | yes | Session signing secret, at least 32 characters (`openssl rand -base64 32`). Also the key from which the OAuth `state` signature key is derived. Changing it signs everyone out. |
| `ENCRYPTION_KEY` | yes | 32 bytes, base64 (`openssl rand -base64 32`). Encrypts stored Google tokens (AES-256-GCM). Changing it makes stored tokens unreadable; affected connections turn `invalid` and hosts must reconnect. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | set both or neither | The Web OAuth client. Without them the API starts, but connecting Google answers `503 calendar_unavailable` ("Google OAuth is not configured"), so nobody can be booked. |
| `AUTH_DISABLE_SIGNUP` | no (compose default `true`) | Initial value of the admin switch **Admin → Allow public registration** while it has never been saved: `true` = closed once the first user exists, `false` = open. The first sign-up always works on an empty instance. Once an admin uses the switch, the stored value wins and this variable is ignored. |
| `BETTER_AUTH_URL` | no (defaults to `WEB_URL`) | Better Auth base URL. Must equal `WEB_URL` (the API refuses to start otherwise); auth is served through the web origin. |
| `CLIENT_IP_HEADER` | no (recommended behind Cloudflare) | Request header that carries the visitor IP for all rate limits, e.g. `cf-connecting-ip`. Set the same value on `web`. See [Client IP and rate limits](#client-ip-and-rate-limits). |
| `BOOKING_LIMIT_PER_ATTENDEE` | no (default `3`) | Accepted future bookings one attendee email may hold per host. More → `429 booking_limit`. |
| `BOOKING_LIMIT_PER_HOUR` | no (default `20`) | Bookings created per host in a rolling hour, cancelled ones included. More → `429 booking_limit`. |
| `BOOKING_RESCHEDULE_LIMIT` | no (default `3`) | Times one booking may be rescheduled by the invitee; each move makes Google send an update mail. More → `429 booking_limit`. |
| `TURNSTILE_SECRET_KEY` | no | Cloudflare Turnstile secret. With it (and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` on the web build) create and reschedule need a solved captcha (`400 captcha_failed`). |
| `NODE_ENV` | set by compose | `production` in compose. Production refuses to start when `WEB_URL`, `BETTER_AUTH_SECRET` or `ENCRYPTION_KEY` is missing or invalid, and lists every problem. |
| `HOST`, `PORT` | set by compose | Bind address and port, `0.0.0.0:3140`. |
| `DATABASE_PATH` | set by compose | `/data/vibecal.sqlite` on the `vibecal-data` volume. |
| `GOOGLE_MODE` | no | `http` (default) talks to Google. `fake` is an in-memory Google for local development and tests and is refused when `NODE_ENV=production`. Compose does not pass it. |

### Web (`web` service)

| Variable | When | Meaning |
| --- | --- | --- |
| `API_URL` | build + runtime | Internal API origin. The `/api/*` rewrite is resolved at build time; server-side rendering reads it at runtime. Compose sets `http://api:3140` for both; you only change it if you rename the service. |
| `NEXT_PUBLIC_WEB_URL` | build | Public origin for absolute links in the browser bundle. Compose fills it from `WEB_URL`. |
| `NEXT_PUBLIC_IMPRINT_URL`, `NEXT_PUBLIC_PRIVACY_URL` | build, optional | Footer links on public booking pages (shown only when set). |
| `NEXT_PUBLIC_UMAMI_SRC`, `NEXT_PUBLIC_UMAMI_WEBSITE_ID` | build, optional | Umami analytics; the script loads only when both are set. Booking uids are redacted from every event (`/booking/_`, no `rescheduleUid`). |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | build, optional | Cloudflare Turnstile site key; the booking form shows the widget and loads `challenges.cloudflare.com` only when set. Set `TURNSTILE_SECRET_KEY` on `api` as well. |
| `CLIENT_IP_HEADER` | runtime, optional | Same value as on `api`; server-side rendering forwards this header to the API. |

## First start

```sh
git clone https://github.com/vibelabsdotto/vibecal.git
cd vibecal
# create .env with at least WEB_URL, BETTER_AUTH_SECRET, ENCRYPTION_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
chmod 600 .env
docker compose -f docker-compose.yaml -f docker-compose.standalone.yaml up -d --build
docker compose ps                     # both services become healthy
curl -s https://cal.example.com/api/health    # {"ok":true,"db":true}
```

`docker-compose.yaml` only exposes port 3000 inside the Compose network, which is what platforms with their own proxy network (Coolify, Traefik) need. `docker-compose.standalone.yaml` additionally publishes it on the host (`VIBECAL_PORT`, default 3000) for a reverse proxy such as Caddy or nginx on the same machine; bind it to `127.0.0.1` there if the proxy is local.

1. Open `${WEB_URL}/sign-up` and create your account (name, email, password, or **Continue with Google**; the time zone comes from the browser for email sign-up). While the instance has **zero users**, sign-up always works. The **first account becomes admin**.
2. Registration: with `AUTH_DISABLE_SIGNUP=true` (the compose default) nobody else can register afterwards, neither with email nor with Google. As admin you open or close it under **Admin → Allow public registration**, and you create accounts there yourself (with a password, or without one for people who sign in with Google using that email). At least one admin always remains.
3. The new account already has a default schedule "Working hours" (Mon–Fri 09:00–17:00) and an event type `30min`. Your username comes from the email address; change it under **Settings → Profile**.
4. **Settings → Google Calendar → Connect with Google.** After consent you land on `/settings?google=connected`. On failure the URL carries `?google=error&reason=<code>`; the codes are listed in [CONTRACT.md §13](CONTRACT.md#13-decisions-made-during-implementation).
5. Choose the target calendar for new events and the calendars that block slots, then share `${WEB_URL}/<username>`.

Health checks: `api` answers `GET /api/health` with `{"ok":true,"db":true}`; `web` answers `GET /health` without calling the API. Both images run as the non-root `node` user.

## Client IP and rate limits

Rate limits are per client IP: public booking writes 10/min, other public endpoints 120/min, plus Better Auth's own sign-in limits. All of them use one rule, chosen by `CLIENT_IP_HEADER` (set it on `api` and `web`):

- **Unset (default):** the API takes the rightmost `X-Forwarded-For` hop that is not a loopback, link-local or private address. That is right when your own proxy is the only hop in front of VibeCal and appends the real client address. Behind a CDN such as Cloudflare it is the CDN's edge address, so many visitors share one bucket.
- **`cf-connecting-ip`:** behind Cloudflare. Cloudflare overwrites this header with the visitor IP, and a rotated or spoofed `X-Forwarded-For` no longer changes the bucket. It is only trustworthy when the origin accepts **only Cloudflare traffic**: restrict ports 80/443 of the host (or the Traefik/Coolify entrypoint) to [Cloudflare's IP ranges](https://www.cloudflare.com/ips/), or use a Cloudflare Tunnel. Otherwise anyone can reach the origin directly and send any `CF-Connecting-IP`.
- **`x-real-ip`** (or another header): behind a proxy that sets the header itself and overwrites any client value.

The resolved IP is written by the API into an internal header that it overwrites on every request, so clients cannot set it.

## Abuse protection for booking pages

Every booking makes Google send an invitation from the host's account, so public booking pages are guarded:

- Per host, one attendee email can hold at most `BOOKING_LIMIT_PER_ATTENDEE` (3) upcoming bookings, and at most `BOOKING_LIMIT_PER_HOUR` (20) bookings are created per hour, cancelled ones included, and one booking can be rescheduled at most `BOOKING_RESCHEDULE_LIMIT` (3) times. Beyond that the API answers `429 booking_limit`.
- The invitee's notes never go into the Google invitation (only into VibeCal), and URLs, e-mail addresses and line breaks are removed from the name before it becomes the event title.
- Optional Cloudflare Turnstile: create a widget in the Cloudflare dashboard (*Turnstile → Add widget*, hostname = your `WEB_URL` host), then set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (web **build** argument, rebuild) and `TURNSTILE_SECRET_KEY` (api runtime). With both unset nothing changes.

## Coolify

VibeCal deploys on Coolify as one resource:

- Build pack **Docker Compose**, compose file `docker-compose.yaml` from the repository root.
- Assign the domain (e.g. `https://cal.example.com`) to the service **`web`**, port **3000**. Do not expose `api`.
- Behind Cloudflare, set `CLIENT_IP_HEADER=cf-connecting-ip` and allow only Cloudflare's IP ranges to the server's ports 80/443 (see [Client IP and rate limits](#client-ip-and-rate-limits)).
- Set the environment variables in Coolify. `WEB_URL` and every `NEXT_PUBLIC_*` value are **build arguments** of the web image (and `API_URL` is fixed in the compose file at build time), so they must be available at build time: mark them as build variables, and redeploy with a rebuild after changing them.
- The `vibecal-data` volume is persistent across deploys. Keep a single replica.
- Add `${WEB_URL}/api/v1/google/callback` and `${WEB_URL}/api/auth/callback/google` as redirect URIs in the Google OAuth client for the Coolify domain.

## Backups

All state is in the `vibecal-data` volume: `vibecal.sqlite` plus, because SQLite runs in WAL mode, `vibecal.sqlite-wal` and `vibecal.sqlite-shm`. Recent writes may still sit in the `-wal` file, so copying only the main file of a running database can lose data or produce a torn copy.

Consistent online backup with the SQLite backup API (the image has `better-sqlite3` but no `sqlite3` binary):

```sh
docker compose exec api node -e "const D=require('better-sqlite3'); new D('/data/vibecal.sqlite',{readonly:true}).backup('/data/backup.sqlite').then(()=>console.log('ok'))"
docker compose cp api:/data/backup.sqlite ./vibecal-$(date +%F).sqlite
docker compose exec api rm /data/backup.sqlite
```

Alternatively stop the API (`docker compose stop api`), copy all three files from the volume, and start it again.

Back up `.env` as well (separately and securely): without the same `ENCRYPTION_KEY`, a restored database cannot decrypt the Google tokens and every host has to reconnect.

To restore: `docker compose stop`, replace `vibecal.sqlite` in the volume with the backup, delete `vibecal.sqlite-wal` and `vibecal.sqlite-shm`, `docker compose up -d`.

## Upgrades

```sh
git pull
docker compose up -d --build
```

Upgrading an instance from before roles existed makes the earliest-created account admin (migration `0002_admin_roles`, re-checked on every start whenever no admin exists); registration keeps following `AUTH_DISABLE_SIGNUP` until an admin changes it.

Database migrations live in `apps/api/drizzle/` and are applied automatically when the API starts, before it accepts requests; applied migrations are tracked in the `__vibecal_migrations` table. Take a backup before upgrading. Rolling back to an older image after a migration is not supported; restore the backup instead.
