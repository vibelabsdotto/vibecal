import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { eq } from 'drizzle-orm';
import { isValidTimeZone } from '../common/time';
import type { AppConfig } from '../config/app-config';
import type { Db } from '../database/database.service';
import { RESOLVED_CLIENT_IP_HEADER } from '../http/client-ip';
import { account, session, user, verification } from '../database/schema';
import {
  hasUsers,
  promoteIfNoAdmin,
  readSignupOpen,
} from '../instance/instance-settings';
import { createUserDefaults, DEFAULT_TIME_ZONE } from '../users/user-defaults';
import { pickUsername } from '../users/username';
import { currentAdminProvisioning } from './provisioning';

/** Error code of a refused sign-up (email: 403 body, Google: `?error=`). */
export const SIGNUP_DISABLED = 'SIGNUP_DISABLED';

/**
 * Better Auth (contract §3): email + password and (when configured) Google
 * sign-in, cookie sessions, served under /api/auth/* through the web origin.
 * Mounted in `configureApp` before the Nest router, so the AuthGuard never
 * runs there.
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
    socialProviders:
      config.googleClientId && config.googleClientSecret
        ? {
            google: {
              clientId: config.googleClientId,
              clientSecret: config.googleClientSecret,
              prompt: 'select_account',
            },
          }
        : {},
    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        trustedProviders: ['google'],
        requireLocalEmailVerified: false,
      },
    },
    disabledPaths: ['/update-user', '/change-email', '/delete-user'],
    advanced: {
      cookiePrefix: 'vibecal',
      database: { generateId: 'uuid' },
      ipAddress: { ipAddressHeaders: [RESOLVED_CLIENT_IP_HEADER] },
    },
    user: {
      additionalFields: {
        username: { type: 'string', required: false, input: false },
        role: {
          type: 'string',
          required: false,
          input: false,
          defaultValue: 'user',
        },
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
            const provisioning = currentAdminProvisioning();
            if (!provisioning && hasUsers(db) && !readSignupOpen(db, config)) {
              throw new APIError('FORBIDDEN', {
                code: SIGNUP_DISABLED,
                message:
                  'Sign-up is closed on this instance. Ask an admin to create an account for you.',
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
            const role = provisioning?.role ?? 'user';
            return Promise.resolve({
              data: { ...data, username, timeZone, locale, role },
            });
          },
          after: (created) => {
            promoteIfNoAdmin(db, created.id);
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
