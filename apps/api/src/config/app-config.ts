import { Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { parseEncryptionKey } from '../common/crypto';

export type NodeEnv = 'development' | 'production' | 'test';
export type GoogleMode = 'http' | 'fake';

export interface AppConfigValues {
  nodeEnv: NodeEnv;
  host: string;
  port: number;
  databasePath: string;
  webUrl: string;
  betterAuthUrl: string;
  betterAuthSecret: string;
  encryptionKey: Buffer;
  googleClientId: string | null;
  googleClientSecret: string | null;
  /** `fake` = in-memory Google client, development and test only. */
  googleMode: GoogleMode;
  authDisableSignup: boolean;
  /** Lower-case request header carrying the client IP, or null = X-Forwarded-For. */
  clientIpHeader: string | null;
  /** Accepted future bookings per attendee email and host. */
  bookingLimitPerAttendee: number;
  /** Bookings created per host per rolling hour, cancelled ones included. */
  bookingLimitPerHour: number;
  /** Times one booking may be rescheduled by the invitee. */
  rescheduleLimit: number;
  /** Cloudflare Turnstile secret; null = no captcha. */
  turnstileSecretKey: string | null;
}

/**
 * Typed, validated runtime configuration (contract §10). Inject `AppConfig`
 * anywhere; it is provided globally by `AppConfigModule`.
 */
export class AppConfig implements AppConfigValues {
  readonly nodeEnv!: NodeEnv;
  readonly host!: string;
  readonly port!: number;
  readonly databasePath!: string;
  /** Public web origin without trailing slash, e.g. https://cal.vibelabs.to */
  readonly webUrl!: string;
  readonly betterAuthUrl!: string;
  readonly betterAuthSecret!: string;
  /** 32-byte AES-256-GCM key decoded from ENCRYPTION_KEY. */
  readonly encryptionKey!: Buffer;
  readonly googleClientId!: string | null;
  readonly googleClientSecret!: string | null;
  readonly googleMode!: GoogleMode;
  readonly authDisableSignup!: boolean;
  readonly clientIpHeader!: string | null;
  readonly bookingLimitPerAttendee!: number;
  readonly bookingLimitPerHour!: number;
  readonly rescheduleLimit!: number;
  readonly turnstileSecretKey!: string | null;

  constructor(values: AppConfigValues) {
    Object.assign(this, values);
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  get googleConfigured(): boolean {
    return this.googleClientId !== null && this.googleClientSecret !== null;
  }

  /** `${WEB_URL}/api/v1/google/callback` (contract §6). */
  get googleRedirectUri(): string {
    return `${this.webUrl}/api/v1/google/callback`;
  }
}

export class ConfigError extends Error {
  constructor(problems: string[]) {
    super(
      `Invalid configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}\nSee .env.example.`,
    );
    this.name = 'ConfigError';
  }
}

type Env = Record<string, string | undefined>;

const PLACEHOLDER = /^replace-me/i;

/**
 * Parses and validates the environment. Production fails fast on any missing
 * or invalid required value; development and test fill in local defaults and
 * ephemeral secrets (sessions and encrypted tokens do not survive a restart).
 */
export function loadConfig(env: Env = process.env): AppConfig {
  const problems: string[] = [];
  const nodeEnv = parseNodeEnv(env.NODE_ENV, problems);
  const production = nodeEnv === 'production';
  const logger = new Logger('AppConfig');

  const value = (name: string): string | undefined => {
    const raw = env[name]?.trim();
    return raw ? raw : undefined;
  };

  const webUrl = parseOrigin('WEB_URL', value('WEB_URL'), problems, {
    required: production,
    fallback: 'http://localhost:3040',
  });
  if (value('WEB_URL') && !isAllowedWebUrl(webUrl, production)) {
    problems.push(
      production
        ? 'WEB_URL must use https:// in production'
        : 'WEB_URL must use https://, or http:// on localhost',
    );
  }
  const betterAuthUrl = parseOrigin(
    'BETTER_AUTH_URL',
    value('BETTER_AUTH_URL'),
    problems,
    { required: false, fallback: webUrl },
  );
  if (betterAuthUrl !== webUrl) {
    problems.push('BETTER_AUTH_URL must equal WEB_URL');
  }

  let betterAuthSecret = value('BETTER_AUTH_SECRET');
  if (betterAuthSecret && PLACEHOLDER.test(betterAuthSecret)) {
    betterAuthSecret = undefined;
  }
  if (betterAuthSecret && betterAuthSecret.length < 32) {
    problems.push('BETTER_AUTH_SECRET must be at least 32 characters');
  } else if (!betterAuthSecret) {
    if (production) problems.push('BETTER_AUTH_SECRET is required');
    else {
      betterAuthSecret = randomBytes(32).toString('base64url');
      if (nodeEnv === 'development') {
        logger.warn(
          'BETTER_AUTH_SECRET not set, using an ephemeral secret (sessions end on restart)',
        );
      }
    }
  }

  let encryptionKey: Buffer | undefined;
  const rawKey = value('ENCRYPTION_KEY');
  if (rawKey && !PLACEHOLDER.test(rawKey)) {
    try {
      encryptionKey = parseEncryptionKey(rawKey);
    } catch (error) {
      problems.push((error as Error).message);
    }
  } else if (production) {
    problems.push('ENCRYPTION_KEY is required (32 bytes, base64)');
  } else {
    encryptionKey = randomBytes(32);
    if (nodeEnv === 'development') {
      logger.warn(
        'ENCRYPTION_KEY not set, using an ephemeral key (stored Google tokens become unreadable on restart)',
      );
    }
  }

  const port = Number(value('PORT') ?? '3140');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    problems.push('PORT must be an integer between 1 and 65535');
  }

  const googleClientId = value('GOOGLE_CLIENT_ID') ?? null;
  const googleClientSecret = value('GOOGLE_CLIENT_SECRET') ?? null;
  if ((googleClientId === null) !== (googleClientSecret === null)) {
    problems.push(
      'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together',
    );
  }

  const googleMode = value('GOOGLE_MODE') ?? 'http';
  if (googleMode !== 'http' && googleMode !== 'fake') {
    problems.push('GOOGLE_MODE must be http or fake');
  } else if (googleMode === 'fake' && production) {
    problems.push(
      'GOOGLE_MODE=fake is only allowed when NODE_ENV is development or test',
    );
  }

  const disableSignup = value('AUTH_DISABLE_SIGNUP') ?? 'false';
  if (disableSignup !== 'true' && disableSignup !== 'false') {
    problems.push('AUTH_DISABLE_SIGNUP must be true or false');
  }

  const clientIpHeader = value('CLIENT_IP_HEADER')?.toLowerCase() ?? null;
  if (clientIpHeader !== null && !/^[a-z0-9-]+$/.test(clientIpHeader)) {
    problems.push(
      'CLIENT_IP_HEADER must be a header name such as cf-connecting-ip',
    );
  }

  const bookingLimitPerAttendee = positiveInt(
    'BOOKING_LIMIT_PER_ATTENDEE',
    value('BOOKING_LIMIT_PER_ATTENDEE'),
    3,
    problems,
  );
  const bookingLimitPerHour = positiveInt(
    'BOOKING_LIMIT_PER_HOUR',
    value('BOOKING_LIMIT_PER_HOUR'),
    20,
    problems,
  );

  const rescheduleLimit = positiveInt(
    'BOOKING_RESCHEDULE_LIMIT',
    value('BOOKING_RESCHEDULE_LIMIT'),
    3,
    problems,
  );

  if (problems.length > 0 || !betterAuthSecret || !encryptionKey) {
    throw new ConfigError(problems);
  }

  return new AppConfig({
    nodeEnv,
    host: value('HOST') ?? '0.0.0.0',
    port,
    databasePath: value('DATABASE_PATH') ?? './data/vibecal.sqlite',
    webUrl,
    betterAuthUrl,
    betterAuthSecret,
    encryptionKey,
    googleClientId,
    googleClientSecret,
    googleMode: googleMode === 'fake' ? 'fake' : 'http',
    authDisableSignup: disableSignup === 'true',
    clientIpHeader,
    bookingLimitPerAttendee,
    bookingLimitPerHour,
    rescheduleLimit,
    turnstileSecretKey: value('TURNSTILE_SECRET_KEY') ?? null,
  });
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isAllowedWebUrl(origin: string, production: boolean): boolean {
  const url = new URL(origin);
  if (url.protocol === 'https:') return true;
  return !production && LOCAL_HOSTS.has(url.hostname);
}

function positiveInt(
  name: string,
  raw: string | undefined,
  fallback: number,
  problems: string[],
): number {
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    problems.push(`${name} must be a positive integer`);
    return fallback;
  }
  return parsed;
}

function parseNodeEnv(raw: string | undefined, problems: string[]): NodeEnv {
  const nodeEnv = raw?.trim() || 'development';
  if (
    nodeEnv !== 'development' &&
    nodeEnv !== 'production' &&
    nodeEnv !== 'test'
  ) {
    problems.push('NODE_ENV must be development, production or test');
    return 'development';
  }
  return nodeEnv;
}

function parseOrigin(
  name: string,
  raw: string | undefined,
  problems: string[],
  options: { required: boolean; fallback: string },
): string {
  if (!raw) {
    if (options.required) problems.push(`${name} is required`);
    return options.fallback;
  }
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:')
      throw new Error();
    if (url.pathname !== '/' || url.search || url.hash) {
      problems.push(
        `${name} must be an origin without path, e.g. https://cal.example.com`,
      );
    }
    return url.origin;
  } catch {
    problems.push(`${name} must be an absolute http(s) URL`);
    return options.fallback;
  }
}
