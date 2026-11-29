---
name: vibecal
description: "Use when operating a VibeCal instance (self-hosted Calendly-style scheduling with Google Calendar and Google Meet) through its `vibecal` CLI: share scheduling links, create or change event types, change working hours or block days off, check free slots, list today's or this week's bookings, book, reschedule or cancel a meeting on behalf of the host, and check or fix the Google Calendar connection. Not for developing or deploying VibeCal itself."
---

# Operating VibeCal with the CLI

VibeCal gives one host account booking pages (`https://<instance>/<username>/<slug>`). Each booking becomes an event in the host's Google Calendar with a Google Meet link, and **Google emails the invitation, updates and cancellations to the attendee**. Every booking, reschedule or cancel you run therefore notifies a real person.

This skill is instance-neutral. The instance URL, context name and the host's rules come from the task or the human. `work` and `cal.example.com` below are placeholders.

## Setup and selection

1. Use the `vibecal` CLI (Node >= 22). In a VibeCal checkout without a linked binary: `node apps/cli/bin/vibecal.js`.
2. Discover the spec instead of guessing flags: `vibecal commands --json` (every command with usage, example, args, flags, defaults) or `vibecal help <command>`.
3. Check what is selected before reading or writing anything:

```sh
vibecal context list --json
vibecal doctor --json          # instance, token source, health, auth, Google connection
```

Selection order: `--context <name>` | `--instance <url>` > `VIBECAL_INSTANCE` > current local context (`./.vibecal/config.json`) > current global context (`~/.config/vibecal/config.json`). In automation, pin every command to one instance with `--context <name>`.

### Authenticate safely (only when setup is part of the task)

```sh
vibecal context add work --url https://cal.example.com --scope global
printf %s "$VIBECAL_TOKEN_VALUE" | vibecal auth login --context work --token-stdin
vibecal auth status --context work
```

- The URL is the web origin (no path). The host creates a token in the web app under **Settings → API tokens**; format `vcal_` + 48 hex characters.
- The token comes from a secret manager or environment variable through **stdin**. Never pass it as an argument, never echo it, never write it into files, commits, skills or chat. `VIBECAL_TOKEN` works for one-off runs without storing it.
- `vibecal tokens create` prints a new token exactly once. Only run it when asked, and hand the value straight to the secret store.

## How to work

- Read first, then change exactly what was asked. Prefer `--json` and parse it; human output is for showing the human.
- Exit code `0` ok, `1` API or connection error (`{error, message, details?}` with `--json`), `2` usage error (fix the command, don't retry blindly). `409 slot_unavailable` means the time is no longer free: show fresh slots.
- References: event types by slug (`30min`) or id, schedules by id or `default`, bookings by uid (from `/booking/<uid>` links) or id.
- Days: `YYYY-MM-DD`, `today`, `tomorrow`, `+N`. Times: ISO with offset, or local `YYYY-MM-DDTHH:MM` in `--timezone` (default: the host's profile time zone). Be explicit about the time zone whenever the human or the attendee lives elsewhere.

## Workflows

### Share a scheduling link / create an event type

```sh
vibecal event-types list --json                     # existing links (bookingUrl)
vibecal event-types create --title "Intro call" --duration 20 --slug intro --json
vibecal event-types update intro --buffer-after 10 --min-notice 240
```

Give the human the `bookingUrl` from the JSON. `--hidden` keeps a type off the public profile while the direct link still works.

### Block a day off or set special hours on a date

```sh
vibecal schedules override default --date 2026-12-24,2026-12-31 --unavailable
vibecal schedules override default --date 2026-12-30 --hours 10:00-12:00
vibecal schedules clear-override default --date 2026-12-30       # back to weekly hours
```

Dates are in the schedule's time zone. Existing bookings on those days are **not** cancelled; list them (`bookings list --from 2026-12-24 --to 2026-12-24`) and ask the human what to do.

### Change working hours

```sh
vibecal schedules get default
vibecal schedules set-hours default --mon 09:00-12:00,13:00-17:00 --fri 09:00-13:00 --sat off
```

Only the weekdays you pass change. `off` removes a day; `24:00` is a valid end.

### List today's or this week's bookings

```sh
vibecal bookings list --from today --to today
vibecal bookings list --from today --to +6 --json
vibecal bookings list --status past --limit 10
```

### Book a meeting on behalf of the host

1. Confirm with the human: who (name, email), which event type, which time and time zone, any notes.
2. Find free slots and pick one of the returned values:

```sh
vibecal slots 30min --from 2026-12-01 --to 2026-12-03 --timezone Europe/Berlin --json
```

3. After the human confirms the exact slot:

```sh
vibecal bookings create --event 30min --start 2026-12-01T09:00:00.000Z --name "Grace Hopper" --email grace@example.com --timezone America/New_York --json
```

`--timezone` is the **attendee's** time zone. Report the Meet link and the manage URL (`<instance>/booking/<uid>`).

### Reschedule or cancel

```sh
vibecal bookings get "$UID"                                   # what and when
vibecal slots 30min --from 2026-12-02 --to 2026-12-04 --json   # alternatives
vibecal bookings reschedule "$UID" --start 2026-12-02T13:00:00.000Z
vibecal bookings cancel "$UID" --reason "Host is sick" --yes   # only after confirmation
```

Rescheduling keeps the Google event and Meet link and notifies the attendee. Past or cancelled bookings cannot be changed (`409`).

### Check Google Calendar connection health

```sh
vibecal doctor
vibecal google status --json
```

- `connected: false`: run `vibecal google connect` and give the printed URL to the human. They must open it in a browser where they are signed in to VibeCal as the same user.
- `status: "invalid"`: access was revoked or expired; same fix (`google connect`). Until then nobody can book.
- Wrong calendar: `vibecal google calendars`, then `vibecal google set --target <calendarId>` (needs owner/writer access) and `--conflicts id1,id2` for calendars whose busy times should block slots. `vibecal google sync` refreshes the list.
- `calendar_unavailable` (503): Google is unreachable; VibeCal refuses to show slots rather than risk double bookings. Retry later.

### Manage accounts and registration (admin token only)

`vibecal me --json` shows `role`; the `admin` commands need an admin's token (others get `forbidden`, exit 1).

```sh
vibecal admin users list --json
vibecal admin users create --name "Grace Hopper" --email grace@example.com   # signs in with Google using that email
printf %s "$PASSWORD" | vibecal admin users create --name "Grace Hopper" --email grace@example.com --password-stdin
vibecal admin users update grace@example.com --role admin
vibecal admin users delete grace@example.com --yes                          # only after confirmation
vibecal admin settings set --signup closed                                  # only admins create accounts then
```

- Admin-created accounts get a username, working hours and `30min`, even while registration is closed. Google sign-in does not connect the calendar; the new user still connects it in Settings.
- At least one admin must remain, and nobody deletes their own account (`409 conflict`).
- Passwords only via `--password-stdin`, never as an argument or in chat logs.

## Safety rules

- **Confirm with the human before** booking, rescheduling or cancelling on their behalf, before deleting event types or schedules, before `google disconnect`, before revoking tokens, and before deleting accounts or changing roles or registration. State exactly what will happen and who gets notified.
- Pass `--yes` only after that confirmation. Without a terminal, destructive commands (`event-types delete`, `schedules delete`, `bookings cancel`, `google disconnect`, `tokens revoke`, `admin users delete`) refuse with exit code 2 unless `--yes` is given. Don't work around it.
- Never invent attendee emails. A typo sends a real calendar invitation to a stranger.
- Changing `me update --username` changes every public booking URL; only on explicit request.
- Never print, log or store API tokens anywhere except the CLI config via `auth login --token-stdin`.
