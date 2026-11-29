# vibecal CLI

Agent-friendly command line for a VibeCal instance. Plain ESM, Node >= 22, zero runtime dependencies.

```sh
node apps/cli/bin/vibecal.js help        # or `vibecal help` when installed via npm link
```

## Instances, contexts and tokens

The instance URL is the **web origin** (e.g. `https://cal.vibelabs.to`, locally `http://localhost:3040`). The CLI calls `${url}/api/v1/...` with `Authorization: Bearer vcal_…`.

- Global config: `~/.config/vibecal/config.json` (directory 0700, file 0600)
- Local config: `./.vibecal/config.json` (same permissions, gets its own `.gitignore`)
- Format: `{ "current": "<name>", "contexts": { "<name>": { "url": "...", "token": "vcal_..." } } }`

Selection: `--context <name>` | `--instance <url>` (mutually exclusive) > `VIBECAL_INSTANCE` > current local context > current global context.
Token: `VIBECAL_TOKEN` > token stored on the selected context. Tokens are only read from stdin or the environment, never from argv, and are never printed.

## Output and exit codes

Human-readable text by default. `--json` prints exactly the API JSON; on failure it prints `{ "error": "<code>", "message": "..." }` to stdout. Exit code `0` success, `1` API, connection or check failure, `2` usage error.

## Commands

| Command | What it does |
| --- | --- |
| `help [command]` | All commands, or help for one command or group |
| `commands --json` | Machine-readable spec of every command, its args and flags |
| `context add <name> --url <url> [--scope local\|global]` | Add a context (default scope global); the first context of a scope becomes current |
| `context use <name> [--scope local\|global]` | Make a context current |
| `context list` | List contexts of both scopes (`*` = current, whether a token is stored) |
| `context remove <name> [--scope local\|global]` | Remove a context and its stored token |
| `auth login [--context <name>] --token-stdin` | Verify a token from Settings → API tokens via `GET /api/v1/me` and store it on the context |
| `auth logout [--context <name>]` | Remove the stored token (does not revoke it on the server) |
| `auth status` | Selected instance, token source and whether the token works |
| `health` | `GET /api/health` (no token needed) |
| `doctor` | Selection, token source, health, authentication and Google connection in one report |
| `me` | The authenticated user |

Example:

```sh
vibecal context add local --url http://localhost:3040 --scope local
printf %s "$VIBECAL_TOKEN_VALUE" | vibecal auth login --token-stdin
vibecal doctor
vibecal me --json
```

## Adding commands

Every `lib/commands/*.mjs` file is loaded automatically (sorted by file name) and default-exports an array of `defineCommand({...})` from `lib/registry.mjs`. A command gets `ctx` with `args`, `flags`, `json`, `print(data, humanText)`, `table(rows, columns)`, `keyValues(pairs)`, `selection()`, `instanceUrl()` and `client()` (authenticated `get/post/put/patch/delete` against `/api/v1`). Add tests under `test/` (`node --test`); `test/helpers.mjs` has a sandboxed `cli()` runner and a fake instance.

`npm run check` validates the syntax of every source, loads all commands and runs the tests.
