# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately by email to **security@vibelabs.to**. Do not open a public GitHub issue for security problems.

Include what you can:

- the affected component (`apps/api`, `apps/web`, `apps/cli`, Docker setup) and commit or version,
- steps to reproduce or a proof of concept,
- the impact you expect (for example: read another host's bookings, take over a Google connection, bypass sign-up restrictions).

We aim to acknowledge reports within a few working days and will keep you informed while we work on a fix. Please give us reasonable time to release a fix before disclosing details publicly. We are happy to credit you in the release notes if you wish.

## Supported versions

VibeCal has no versioned releases yet. Only the latest `main` branch is supported; fixes land there. Self-hosters should update to the latest `main` (see [docs/self-hosting.md](docs/self-hosting.md#upgrades)).

## Scope

In scope is the code in this repository:

- **Authentication and tenant isolation:** sessions, sign-up restrictions (`AUTH_DISABLE_SIGNUP`), API tokens (`vcal_…`), access to another user's event types, schedules, bookings, tokens or Google connection.
- **Google integration:** the OAuth connect flow and its `state`, storage and encryption of Google tokens, actions performed in a host's Google Calendar.
- **Public booking API and pages:** booking, rescheduling or cancelling bookings without the booking's uid, leaking attendee data, double booking, bypassing rate limits, XSS, framing of non-public pages.
- **CLI:** leaking tokens (argv, output, config file permissions), sending tokens to an origin other than the selected instance.
- **Deployment artifacts:** the Dockerfiles and `docker-compose.yaml` as shipped.

Out of scope:

- vulnerabilities in your own hosting setup (reverse proxy, TLS, host OS, Coolify) or in Google's services,
- findings that require a compromised host, a leaked `.env` or a stolen API token,
- the public nature of booking pages and of `/booking/<uid>` links, which anyone holding the link can view, reschedule and cancel by design,
- missing hardening headers without a demonstrated impact, and denial of service by volume,
- the upstream project [Cal.diy](https://github.com/calcom/cal.diy); report those to its maintainers.

Please test only against your own instance, never against `cal.vibelabs.to` or other people's instances, and do not access or modify data that is not yours.
