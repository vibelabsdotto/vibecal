import { randomBytes } from 'node:crypto';
import { ConfigError, loadConfig } from './app-config';

const production = {
  NODE_ENV: 'production',
  WEB_URL: 'https://cal.example.com',
  BETTER_AUTH_SECRET: 'x'.repeat(40),
  ENCRYPTION_KEY: randomBytes(32).toString('base64'),
};

describe('loadConfig', () => {
  it('fills development defaults', () => {
    const config = loadConfig({ NODE_ENV: 'test' });
    expect(config.webUrl).toBe('http://localhost:3040');
    expect(config.betterAuthUrl).toBe('http://localhost:3040');
    expect(config.port).toBe(3140);
    expect(config.host).toBe('0.0.0.0');
    expect(config.encryptionKey).toHaveLength(32);
    expect(config.googleConfigured).toBe(false);
  });

  it('accepts a complete production configuration', () => {
    const config = loadConfig({
      ...production,
      WEB_URL: 'https://cal.example.com/',
    });
    expect(config.webUrl).toBe('https://cal.example.com');
    expect(config.googleRedirectUri).toBe(
      'https://cal.example.com/api/v1/google/callback',
    );
    expect(config.authDisableSignup).toBe(false);
  });

  it('fails fast in production when required values are missing or invalid', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(ConfigError);
    expect(() =>
      loadConfig({ ...production, BETTER_AUTH_SECRET: 'short' }),
    ).toThrow('at least 32');
    expect(() =>
      loadConfig({ ...production, ENCRYPTION_KEY: 'replace-me' }),
    ).toThrow('ENCRYPTION_KEY');
    expect(() => loadConfig({ ...production, GOOGLE_CLIENT_ID: 'id' })).toThrow(
      'together',
    );
    expect(() =>
      loadConfig({ ...production, AUTH_DISABLE_SIGNUP: 'yes' }),
    ).toThrow('AUTH_DISABLE_SIGNUP');
  });

  it('allows GOOGLE_MODE=fake only in development and test', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).googleMode).toBe('http');
    expect(
      loadConfig({ NODE_ENV: 'development', GOOGLE_MODE: 'fake' }).googleMode,
    ).toBe('fake');
    expect(() => loadConfig({ ...production, GOOGLE_MODE: 'fake' })).toThrow(
      'GOOGLE_MODE=fake',
    );
    expect(() => loadConfig({ NODE_ENV: 'test', GOOGLE_MODE: 'mock' })).toThrow(
      'GOOGLE_MODE',
    );
  });

  it('requires https for WEB_URL in production and http only on localhost otherwise', () => {
    expect(() =>
      loadConfig({ ...production, WEB_URL: 'http://cal.example.com' }),
    ).toThrow('WEB_URL must use https:// in production');
    expect(() =>
      loadConfig({ ...production, WEB_URL: 'http://localhost:3040' }),
    ).toThrow('WEB_URL must use https:// in production');
    expect(
      loadConfig({ NODE_ENV: 'development', WEB_URL: 'http://localhost:3040' })
        .webUrl,
    ).toBe('http://localhost:3040');
    expect(
      loadConfig({ NODE_ENV: 'test', WEB_URL: 'http://127.0.0.1:3040' }).webUrl,
    ).toBe('http://127.0.0.1:3040');
    expect(() =>
      loadConfig({
        NODE_ENV: 'development',
        WEB_URL: 'http://cal.example.com',
      }),
    ).toThrow('WEB_URL must use https://, or http:// on localhost');
  });

  it('requires BETTER_AUTH_URL to equal WEB_URL', () => {
    expect(
      loadConfig({ ...production, BETTER_AUTH_URL: 'https://cal.example.com/' })
        .betterAuthUrl,
    ).toBe('https://cal.example.com');
    expect(() =>
      loadConfig({
        ...production,
        BETTER_AUTH_URL: 'https://auth.example.com',
      }),
    ).toThrow('BETTER_AUTH_URL must equal WEB_URL');
  });

  it('parses the client IP header, booking limits and Turnstile secret', () => {
    const defaults = loadConfig({ NODE_ENV: 'test' });
    expect(defaults.clientIpHeader).toBeNull();
    expect(defaults.bookingLimitPerAttendee).toBe(3);
    expect(defaults.bookingLimitPerHour).toBe(20);
    expect(defaults.turnstileSecretKey).toBeNull();

    const custom = loadConfig({
      NODE_ENV: 'test',
      CLIENT_IP_HEADER: 'CF-Connecting-IP',
      BOOKING_LIMIT_PER_ATTENDEE: '5',
      BOOKING_LIMIT_PER_HOUR: '50',
      TURNSTILE_SECRET_KEY: 'secret',
    });
    expect(custom.clientIpHeader).toBe('cf-connecting-ip');
    expect(custom.bookingLimitPerAttendee).toBe(5);
    expect(custom.bookingLimitPerHour).toBe(50);
    expect(custom.turnstileSecretKey).toBe('secret');

    expect(() =>
      loadConfig({ NODE_ENV: 'test', CLIENT_IP_HEADER: 'x forwarded' }),
    ).toThrow('CLIENT_IP_HEADER');
    expect(() =>
      loadConfig({ NODE_ENV: 'test', BOOKING_LIMIT_PER_HOUR: '0' }),
    ).toThrow('BOOKING_LIMIT_PER_HOUR');
    expect(() =>
      loadConfig({ NODE_ENV: 'test', BOOKING_LIMIT_PER_ATTENDEE: '2.5' }),
    ).toThrow('BOOKING_LIMIT_PER_ATTENDEE');
  });
});
