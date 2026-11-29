# VibeCal

VibeCal is a minimal, self-hosted scheduling app in the spirit of Calendly. You connect your Google Calendar, publish booking pages, and people pick a free slot. Every booking becomes an event in your Google Calendar with a Google Meet link, and Google sends the invitation, updates and cancellations to the invitee.

It runs as one Docker Compose stack (Next.js web, NestJS API, SQLite) and comes with a dependency-free CLI built for AI agents.

VibeCal is an independent VibeLabs rewrite derived from [Cal.diy](https://github.com/calcom/cal.diy) (MIT), revision [`ae027bb70e694e2d2c44569f398d6cbcee0389b1`](https://github.com/calcom/cal.diy/tree/ae027bb70e694e2d2c44569f398d6cbcee0389b1). Slot generation, availability and the booker UX are ported from there; the monorepo, tRPC, Prisma, app store and enterprise code are not. See [NOTICE](NOTICE) and [LICENSE](LICENSE).

| Booking page | Confirmation | Dashboard |
| --- | --- | --- |
| ![Booker with month calendar and free slots](docs/screenshots/booker.png) | ![Booking confirmation with Google Meet link](docs/screenshots/booking-confirmation.png) | ![Upcoming bookings in the dashboard](docs/screenshots/dashboard-bookings.png) |

## What it is, and what it is not

VibeCal does one thing: hosts with Google Calendar and Google Meet.

- **Only Google.** Google Calendar is the only calendar and Google Meet the only video provider. Without a connected Google account nobody can book you.
- **No email from VibeCal.** VibeCal has no mail server or mail provider. Google Calendar sends the invitation, the update on reschedule and the cancellation (`sendUpdates=all`).
- **Not included:** teams, round robin, workflows, webhooks, payments, custom booking questions, SMS, embed SDK, routing forms, organizations, SSO beyond Google sign-in, other calendars or video apps.

## Features

- **Booking pages:** a public profile (`/<username>`) and a booker per event type (`/<username>/<slug>`) with month calendar, slot list, 12/24 h toggle, time zone picker and a booking form. Desktop shows three columns, phones get stacked steps. Hidden event types are bookable by direct link only.
- **Manage page:** `/booking/<uid>` shows what and when (in the invitee's time zone), the Meet link, and lets the invitee reschedule or cancel with a reason.
- **Availability:** several schedules with weekly hours (several intervals per day, "copy times to…"), a time zone per schedule and date overrides for days off or different hours.
- **Event types:** duration, slot interval, buffers before and after, minimum notice, booking window, own schedule or the default one.
- **Conflict checking:** Google free/busy across the calendars you choose plus your own VibeCal bookings. If Google cannot be reached, VibeCal shows no slots instead of risking a double booking.
- **Dashboard:** upcoming, past and cancelled bookings; event types; availability; settings for profile, sign-in methods, Google Calendar (target calendar, conflict calendars, reconnect, disconnect) and API tokens.
- **Sign-in:** email and password, and "Continue with Google" with the same OAuth client as the calendar (an existing account with the same email is linked automatically). Google sign-in does not connect the calendar.
- **Admins and registration:** the first account becomes admin. Admins manage accounts under `/admin` (create, also without a password for Google sign-in; change roles; delete) and switch public registration on or off.
- **German and English** in the dashboard (per user) and on public pages (`?lang=`, then `Accept-Language`, then the host's language). Light and dark mode.
- **Agent CLI:** `vibecal` covers everything above with `--json`, stable exit codes and a machine-readable command spec, plus an [agent skill](skills/vibecal/SKILL.md).
- **Self-hosted:** SQLite on one volume, migrations on start, Google tokens encrypted at rest (AES-256-GCM), API tokens stored as SHA-256 hashes, public pages can be embedded in an iframe.

## Quick start with Docker Compose

You need a host with Docker Compose, a domain with HTTPS in front of port 3000, and a Google OAuth client ([setup guide](docs/self-hosting.md#google-cloud-setup)).

```sh
git clone https://github.com/vibelabsdotto/vibecal.git
cd vibecal
cat > .env <<EOF
WEB_URL=https://cal.example.com
BETTER_AUTH_SECRET=$(openssl rand -base64 32)
ENCRYPTION_KEY=$(openssl rand -base64 32)
GOOGLE_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
EOF
chmod 600 .env
docker compose -f docker-compose.yaml -f docker-compose.standalone.yaml up -d --build   # publishes port 3000
```

Open `https://cal.example.com/sign-up` and create your account (email and password, or Google). The first account becomes admin. While the instance has no users, sign-up is always open; after that the compose default `AUTH_DISABLE_SIGNUP=true` keeps it closed until you open it under **Admin**. Then connect Google Calendar under **Settings**.

Read [docs/self-hosting.md](docs/self-hosting.md) before you go live: Google Cloud setup, every environment variable, Coolify, backups and upgrades.

## Local development

Requirements: Node.js 22 or newer.

```sh
npm install
cp .env.example .env
```

In `.env`, set `GOOGLE_MODE=fake` to develop without a Google account: OAuth completes instantly as `fake@example.com`, free/busy is empty apart from bookings made through it, and events get `https://meet.google.com/fake-…` links. The API refuses `fake` unless `NODE_ENV` is `development` or `test`. Without real values for `BETTER_AUTH_SECRET` and `ENCRYPTION_KEY`, development uses ephemeral secrets, so sessions and the stored Google connection do not survive an API restart; generate both with `openssl rand -base64 32` to keep them.

```sh
npm run dev:api   # API on http://localhost:3140 (SQLite in apps/api/data/)
npm run dev:web   # web on http://localhost:3040, proxies /api to the API
```

Open http://localhost:3040/sign-up. Both scripts load the root `.env`. Always use the web origin (port 3040) in the browser and the CLI; the API port is internal.

Quality gates, run from the root:

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

[docs/feature-map.md](docs/feature-map.md) lists every feature with its route, endpoint, CLI command and how to verify it in the running app.

## CLI for agents

The `vibecal` CLI talks to the web origin with an API token. Create the token in the web app under **Settings → API tokens**; it is shown once.

```sh
npm link --workspace apps/cli --ignore-scripts      # or: node apps/cli/bin/vibecal.js
vibecal context add work --url https://cal.example.com
printf %s "$VIBECAL_TOKEN_VALUE" | vibecal auth login --token-stdin
vibecal doctor

vibecal event-types list
vibecal slots 30min --from tomorrow --to +7
vibecal bookings list --from today --to +6
vibecal schedules override default --date 2026-12-24 --unavailable
vibecal commands --json                              # machine-readable spec of every command
```

Tokens are read from stdin or `VIBECAL_TOKEN`, never from arguments. Destructive commands need `--yes` when not run in a terminal. Full reference: [apps/cli/README.md](apps/cli/README.md). Agents operating an instance should load [skills/vibecal/SKILL.md](skills/vibecal/SKILL.md).

## Project layout

| Path | What |
| --- | --- |
| `apps/api` | NestJS 11 API: Better Auth, drizzle-orm + better-sqlite3, slot engine, Google Calendar client |
| `apps/web` | Next.js 16 App Router: dashboard and public booking pages, Tailwind v4, shadcn (Base UI) |
| `apps/cli` | `vibecal` CLI, plain ESM, zero runtime dependencies |
| `skills/vibecal` | Agent skill for operating an instance through the CLI |
| `docs/CONTRACT.md` | Binding spec: scope, API, schema, CLI, deploy |
| `docs/self-hosting.md` | Production setup, Google Cloud, configuration, backups, upgrades |
| `docs/feature-map.md` | Feature vocabulary for runtime verification |
| `docker-compose.yaml` | Self-host stack: `api` + `web` + `vibecal-data` volume |

## Security

Report vulnerabilities to security@vibelabs.to. See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Original work Copyright (c) 2020-present Cal.com, Inc.; VibeCal adaptation Copyright (c) 2026 VibeLabs. There is no warranty or support SLA. Operators are responsible for their host, credentials, backups and applicable law.
