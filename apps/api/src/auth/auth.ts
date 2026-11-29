import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { count, eq } from 'drizzle-orm';
import { isValidTimeZone } from '../common/time';
import type { AppConfig } from '../config/app-config';
import type { Db } from '../database/database.service';
import { RESOLVED_CLIENT_IP_HEADER } from '../http/client-ip';
import { account, session, user, verification } from '../database/schema';
import { createUserDefaults, DEFAULT_TIME_ZONE } from '../users/user-defaults';
import { pickUsername } from '../users/username';

/**
 * Better Auth (contract §3): email + password, cookie sessions, served under
 * /api/auth/* through the web origin. Mounted in `configureApp` before the
 * Nest router, so the AuthGuard never runs there.
 *
 * Sign-up payload: `{ name, email, password, timeZone?, locale? }`.
 */
export function createAuth(db: Db, config: AppConfig) {
  return betterAuth({
    appName: 'VibeCal',
    baseURL: config.betterAuthUrl,
    basePath: '/api/auth',
    secret: config.betterAuthSecret,
    trustedOrigins: [config.webUrl],
    telemetry: { enabled: false },
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: { user, session, account, verification },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    disabledPaths: ['/update-user', '/change-email', '/delete-user'],
    advanced: {
      cookiePrefix: 'vibecal',
      database: { generateId: 'uuid' },
      ipAddress: { ipAddressHeaders: [RESOLVED_CLIENT_IP_HEADER] },
    },
    user: {
      additionalFields: {
        username: { type: 'string', required: false, input: false },
        timeZone: {
          type: 'string',
          required: false,
          input: true,
          defaultValue: DEFAULT_TIME_ZONE,
        },
        locale: {
          type: 'string',
          required: false,
          input: true,
          defaultValue: 'de',
        },
        timeFormat: {
          type: 'number',
          required: false,
          input: false,
          defaultValue: 24,
        },
        weekStart: {
          type: 'number',
          required: false,
          input: false,
          defaultValue: 1,
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: (data) => {
            const users = db.select({ n: count() }).from(user).get()?.n ?? 0;
            if (users > 0 && config.authDisableSignup) {
              throw new APIError('FORBIDDEN', {
                code: 'SIGNUP_DISABLED',
                message: 'Sign-up is disabled on this instance',
              });
            }
            const email = String(data.email);
            const username = pickUsername(
              email.split('@')[0] ?? email,
              (candidate) =>
                db
                  .select({ id: user.id })
                  .from(user)
                  .where(eq(user.username, candidate))
                  .get() !== undefined,
            );
            const timeZone =
              typeof data.timeZone === 'string' &&
              isValidTimeZone(data.timeZone)
                ? data.timeZone
                : DEFAULT_TIME_ZONE;
            const locale = data.locale === 'en' ? 'en' : 'de';
            return Promise.resolve({
              data: { ...data, username, timeZone, locale },
            });
          },
          after: (created) => {
            const timeZone =
              typeof created.timeZone === 'string'
                ? created.timeZone
                : DEFAULT_TIME_ZONE;
            createUserDefaults(db, created.id, timeZone);
            return Promise.resolve();
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
