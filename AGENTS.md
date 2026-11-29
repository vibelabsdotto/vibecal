# AGENTS.md — VibeCal

Minimal self-hosted scheduling (Calendly-style) with Google Calendar + Google Meet. Next.js + NestJS + SQLite + Better Auth + agent CLI. MIT, derived from Cal.diy.

## Binding sources

1. `docs/CONTRACT.md` — scope, API, DB schema, CLI spec, deploy. Do not deviate; change the contract first.
2. Conventions reference (do not copy blindly): `~/Coding/vibe-crm` (same stack). UI reference: `~/Coding/vibe-crm/apps/web`, `~/Coding/vibeschedule/apps/frontend`.
3. Domain reference: `~/Coding/_ref/cal.diy` (slots, availability, Google Calendar, booker UX).

## Lanes (parallel agents)

- Work only in your directory: `apps/api` | `apps/web` | `apps/cli` | `skills`. Root files (`package.json`, `package-lock.json`, `docs/`, compose) are owned by the coordinator.
- Scope commits to your path (`git add apps/api`), never `git commit -a`. Work directly on `main` in this checkout, no branches or worktrees.
- No `npm install` in lanes. Missing dependency → report it instead of installing.
- Typecheck, lint, tests and build of your lane must be green before you report done.
- No secrets in git. `.env*` is gitignored; only `.env.example` with placeholders.

## Local development

```sh
npm run dev:api   # http://localhost:3140 (API, SQLite in apps/api/data/)
npm run dev:web   # http://localhost:3040 (web, proxies /api to the API)
```

Local env lives in `.env` at the root (gitignored, template `.env.example`). Google OAuth credentials for local dev: `~/.config/vibecal/google-oauth.json` (0600, never print it).

## Style

- TypeScript strict, ESLint flat config. No `eslint-disable`, `@ts-ignore`, `@ts-expect-error`.
- No comments that justify workarounds; fix the cause.
- Smallest working slice first, then harden. Tests are part of the work.
- Code and identifiers in English. UI text via the i18n dictionaries (de in du-form, en).
- Runtime verification uses `docs/feature-map.md`; prove features in the running app before reporting done.
