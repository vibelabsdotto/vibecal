# vibecal CLI

Command line for a VibeCal instance, built for AI agents and scripts: predictable output, `--json` everywhere, stable exit codes and a machine-readable command spec (`vibecal commands --json`). Plain ESM, Node >= 22, zero runtime dependencies.

## Install

From a checkout of the repository:

```sh
npm link --workspace apps/cli --ignore-scripts   # puts `vibecal` on PATH
vibecal help
# or without linking:
node apps/cli/bin/vibecal.js help
```

## Instances, contexts and tokens

The instance URL is the **web origin** (for example `https://cal.example.com`, locally `http://localhost:3040`). The CLI calls `${url}/api/v1/...` with `Authorization: Bearer vcal_…` and never follows redirects, so a token never leaves that origin.

A **context** is a named instance plus an optional stored token.

- Global config: `~/.config/vibecal/config.json` (directory 0700, file 0600)
- Local config: `./.vibecal/config.json` in the current directory (same permissions, gets its own `.gitignore`)
- Format: `{ "current": "<name>", "contexts": { "<name>": { "url": "...", "token": "vcal_..." } } }`

Selection order: `--context <name>` | `--instance <url>` (mutually exclusive) > `VIBECAL_INSTANCE` > current local context > current global context.
Token order: `VIBECAL_TOKEN` > token stored on the selected context.

### Log in with an API token

Create a token in the web app under **Settings → API tokens** (or with `vibecal tokens create` once logged in). Tokens are read only from stdin or `VIBECAL_TOKEN`, never from argv, and the CLI never prints a stored token.

```sh
vibecal context add work --url https://cal.example.com            # first context of a scope becomes current
printf %s "$VIBECAL_TOKEN_VALUE" | vibecal auth login --token-stdin  # verifies via GET /api/v1/me, then stores it
vibecal doctor
```

Pass the token from a secret manager or an environment variable; do not type it into a command line, where it ends up in shell history and process lists.

## Output and exit codes

- Default: compact aligned tables and `key: value` blocks. Times are shown in your profile time zone (or `--timezone`).
- `--json`: exactly the API JSON on stdout. Commands that wrap a `204 No Content` print a small status object (`{"deleted": true, "id": "…"}`, `{"revoked": true, …}`, `{"disconnected": true}`).
- Errors: human mode prints `vibecal: <message>` (plus field errors) to stderr. With `--json` stdout gets `{"error": "<code>", "message": "…", "details"?: …}`. Error codes are the API codes (`bad_request`, `unauthorized`, `not_found`, `conflict`, `slot_unavailable`, `calendar_not_connected`, `calendar_unavailable`, `rate_limited`) plus `connection_error`, `usage_error`, `aborted`.

| Exit code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | API error, connection failure or failed check (`doctor`, `health`, `auth status`) |
| `2` | Usage error: unknown command or flag, missing or invalid argument, or `--yes` needed |

### Destructive commands

`event-types delete`, `schedules delete`, `bookings cancel`, `google disconnect`, `tokens revoke` and `admin users delete` ask `[y/N]` in an interactive terminal. Without a terminal (agents, scripts, CI) they refuse with exit code 2 unless `--yes` is given. Confirm with the owner before passing `--yes`.

### References

- Event types: `<id|slug>`, for example `30min`.
- Schedules: `<id>` or `default` (your default schedule).
- Bookings: `<id|uid>`. The uid is the public handle in `/booking/<uid>` links.
- Days (`--from`, `--to`): `YYYY-MM-DD`, `today`, `tomorrow` or `+N` (N days from today, in your time zone).
- Booking starts (`--start`): ISO-8601 with offset (`2026-12-01T10:00:00+01:00`, `…Z`) or a local `YYYY-MM-DDTHH:MM` in `--timezone` (default: your profile time zone).

## Commands

Every command accepts `--json`, `--help`, `--context <name>` and `--instance <url>`. `vibecal help <command>` shows flags, defaults and an example; `vibecal commands --json` returns the same as data.

### Meta

| Command | What it does |
| --- | --- |
| `vibecal help [command]` | All commands, or flags and an example for one command or group |
| `vibecal commands --json` | Machine-readable spec of every command: description, usage, example, args, flags with type, default and choices, exit codes |

### Contexts and auth

| Command | What it does |
| --- | --- |
| `vibecal context add <name> --url <url> [--scope local\|global]` | Add a context (default scope global); the first context of a scope becomes current |
| `vibecal context use <name> [--scope local\|global]` | Make a context current |
| `vibecal context list` | Contexts of both scopes (`*` = current, whether a token is stored) |
| `vibecal context remove <name> [--scope local\|global]` | Remove a context and its stored token |
| `vibecal auth login [--context <name>] --token-stdin` | Verify a token via `GET /api/v1/me` and store it on the context |
| `vibecal auth logout [--context <name>]` | Remove the stored token (does not revoke it on the server) |
| `vibecal auth status` | Selected instance, token source and whether the token works |
| `vibecal health` | `GET /api/health`, no token needed |
| `vibecal doctor` | Selection, token source, health, authentication and Google connection in one report |

### Profile

| Command | What it does |
| --- | --- |
| `vibecal me` | The authenticated user |
| `vibecal me update [--name] [--username] [--timezone] [--locale de\|en] [--time-format 12\|24] [--week-start 0\|1]` | Change only the given fields (`PATCH /me`) |

```sh
vibecal me update --timezone Europe/Berlin --time-format 24 --week-start 1
```

### Event types

| Command | What it does |
| --- | --- |
| `vibecal event-types list` | Slug, title, duration, hidden and booking URL |
| `vibecal event-types get <id\|slug>` | One event type |
| `vibecal event-types create --title <t> --duration <min> [fields]` | Create; the slug comes from the title unless `--slug` is given |
| `vibecal event-types update <id\|slug> [fields]` | Change only the given fields |
| `vibecal event-types delete <id\|slug> --yes` | Delete (existing bookings stay) |

Fields: `--title`, `--slug`, `--description`, `--duration <min>`, `--interval <min|none>` (slot step, `none` = duration), `--buffer-before <min>`, `--buffer-after <min>`, `--min-notice <min>` (default 120), `--window-days <days>` (default 60), `--schedule <id|default>`, `--hidden` / `--no-hidden`.

```sh
vibecal event-types create --title "Intro call" --duration 20 --slug intro --buffer-after 10
vibecal event-types update intro --hidden
vibecal event-types get intro --json | jq -r .bookingUrl
```

### Availability schedules

| Command | What it does |
| --- | --- |
| `vibecal schedules list` | Schedules with a weekly summary (`*` = default) |
| `vibecal schedules get <id\|default>` | Weekly hours and date overrides |
| `vibecal schedules create --name <n> [--timezone <tz>] [--default] [--mon … --sun]` | Create; time zone defaults to yours, hours to Mon-Fri 09:00-17:00 unless weekday flags are given |
| `vibecal schedules delete <id> --yes` | Delete (not the default or last schedule) |
| `vibecal schedules set-hours <id\|default> [--mon 09:00-12:00,13:00-17:00] … [--sun off]` | Change only the given weekdays; all other days and overrides stay |
| `vibecal schedules set-timezone <id\|default> <tz>` | Change the schedule time zone |
| `vibecal schedules set-default <id>` | Make it the default schedule |
| `vibecal schedules override <id\|default> --date <d>[,<d>…] (--unavailable \| --hours 10:00-12:00[,…])` | Replace the override of those dates |
| `vibecal schedules clear-override <id\|default> --date <d>[,<d>…]` | Remove those dates' overrides (no-op if none) |

Each change reads the schedule, edits only what you asked for and sends the full replacement (`PUT /schedules/:id`). `24:00` is a valid end time.

```sh
vibecal schedules set-hours default --fri 09:00-13:00 --sat off --sun off
vibecal schedules override default --date 2026-12-24,2026-12-31 --unavailable
vibecal schedules override default --date 2026-12-30 --hours 10:00-12:00
vibecal schedules clear-override default --date 2026-12-30
```

### Slots

| Command | What it does |
| --- | --- |
| `vibecal slots <id\|slug> [--from <day>] [--to <day>] [--timezone <tz>]` | Free slots grouped by day in local time; default today … +7 days in your time zone (max 42 days) |

```sh
vibecal slots 30min
vibecal slots 30min --from tomorrow --to +14 --timezone America/New_York --json
```

`--json` returns the API result `{ "timeZone": "...", "slots": { "YYYY-MM-DD": ["<UTC ISO>", …] } }`; pass one of those values as `--start` to book it.

### Bookings

| Command | What it does |
| --- | --- |
| `vibecal bookings list [--status upcoming\|past\|cancelled] [--limit <n>] [--cursor <c>] [--all] [--from <day>] [--to <day>]` | One page by default; `--all` follows `nextCursor`; `--from`/`--to` filter by local day (implies `--all`) |
| `vibecal bookings get <id\|uid>` | An id returns the host view (`Booking`), a uid the public view (`PublicBooking`) |
| `vibecal bookings create --event <slug> --start <ISO> --name <n> --email <e> [--notes] [--timezone] [--locale]` | Book your own event type for someone through the public booking flow; Google sends the invitation |
| `vibecal bookings reschedule <uid\|id> --start <ISO>` | Move to another free slot (same Google event and Meet link, attendee is notified) |
| `vibecal bookings cancel <id\|uid> [--reason <text>] --yes` | Cancel as host; Google sends the cancellation |

```sh
vibecal bookings list --from today --to today          # today's meetings
vibecal bookings list --from today --to +6             # the next 7 days
vibecal bookings create --event 30min --start 2026-12-01T10:00 --name "Grace Hopper" --email grace@example.com --timezone Europe/Berlin
vibecal bookings reschedule "$UID" --start 2026-12-02T14:00
vibecal bookings cancel "$UID" --reason "Sorry, I am sick" --yes
```

`--start` must be one of the free slots (`vibecal slots`), otherwise the API answers `409 slot_unavailable`.

### Google Calendar

| Command | What it does |
| --- | --- |
| `vibecal google status` | Connected account, `active`/`invalid`, target and conflict calendars |
| `vibecal google connect` | Print the OAuth URL; open it in a browser signed in to VibeCal as the same user |
| `vibecal google calendars` | Calendars of the connected account (`*` = target for new events) |
| `vibecal google set [--target <calendarId>] [--conflicts <id1,id2>\|none]` | Target calendar (needs owner/writer access) and calendars whose busy times block slots |
| `vibecal google sync` | Re-read the calendar list from Google |
| `vibecal google disconnect --yes` | Revoke and delete the connection; bookings stay, nobody can book until reconnected |

### API tokens

| Command | What it does |
| --- | --- |
| `vibecal tokens list` | Name, prefix, created, last used (never the token) |
| `vibecal tokens create --name <n>` | Create a token and print it once (unredacted only here) |
| `vibecal tokens revoke <id> --yes` | Revoke; warns when it is the token the CLI is using |

### Admin (token of an admin account; others get `forbidden`)

| Command | What it does |
| --- | --- |
| `vibecal admin users list` | All accounts: name, email, username, role, sign-in methods, calendar connected, upcoming bookings |
| `vibecal admin users create --name <n> --email <e> [--role admin\|user] [--password-stdin]` | Create an account, also while registration is closed (username, working hours and `30min` as on sign-up). Without a password the person signs in with Google using that email. The password is read only from stdin: `printf %s "$PASSWORD" \| vibecal admin users create … --password-stdin` |
| `vibecal admin users update <id\|email> [--name <n>] [--role admin\|user]` | Rename or change the role; the last admin cannot be demoted (`conflict`) |
| `vibecal admin users delete <id\|email> --yes` | Delete the account with all its data and disconnect its Google Calendar; not your own account, not the last admin |
| `vibecal admin settings get` | Whether public registration is open |
| `vibecal admin settings set --signup open\|closed` | Open or close public registration (email and Google sign-up of new accounts) |

## Development

Every `lib/commands/*.mjs` file is loaded automatically (sorted by file name) and default-exports an array of `defineCommand({ name, summary, usage, example, args, flags, destructive, run })` from `lib/registry.mjs`. Flag types are `string`, `boolean` and `integer` (parsed to a number); `default` is documentation for help and `commands --json`. `destructive: true` adds `--yes` and the non-interactive guard. A command gets `ctx` with `args`, `flags`, `json`, `print(data, humanText)`, `table`, `keyValues`, `selection()`, `instanceUrl()`, `client()`, `me()` (cached `GET /me`) and `confirm(question)`.

`npm run check` validates the syntax of every source, loads all commands and runs the tests. The tests run the real binary against an in-memory fake of the contract API (`test/fake-api.mjs`) in a sandboxed `HOME`, and fail when a command lacks a working example or is missing from this README or `llms.txt`.
