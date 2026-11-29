import { eq } from 'drizzle-orm';
import request from 'supertest';
import { RATE_LIMITS } from '../common/throttle';
import { session } from '../database/schema';
import { createTestApp, type TestApp } from '../testing/test-app';

/** POST /public/bookings with an invalid body: throttled before validation. */
const attempt = (t: TestApp, headers: Record<string, string>) =>
  request(t.server).post('/api/v1/public/bookings').set(headers).send({});

describe('client IP for rate limits (CLIENT_IP_HEADER=cf-connecting-ip)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ env: { CLIENT_IP_HEADER: 'cf-connecting-ip' } });
  });

  afterAll(async () => {
    await t.close();
  });

  it('keys the limit on the configured header; rotating X-Forwarded-For does not bypass it', async () => {
    const limit = RATE_LIMITS.booking.limit;
    for (let i = 0; i < limit; i++) {
      const res = await attempt(t, {
        'cf-connecting-ip': '203.0.113.10',
        'x-forwarded-for': `198.51.100.${i + 1}`,
      });
      expect(res.status).toBe(400);
    }
    const blocked = await attempt(t, {
      'cf-connecting-ip': '203.0.113.10',
      'x-forwarded-for': '198.51.100.200',
    });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('rate_limited');

    const other = await attempt(t, {
      'cf-connecting-ip': '203.0.113.11',
      'x-forwarded-for': '198.51.100.200',
    });
    expect(other.status).toBe(400);
  });

  it('a client cannot set the resolved IP header itself', async () => {
    const limit = RATE_LIMITS.booking.limit;
    for (let i = 0; i < limit; i++) {
      await attempt(t, {
        'cf-connecting-ip': '203.0.113.20',
        'x-vibecal-client-ip': `192.0.2.${i + 1}`,
      });
    }
    const blocked = await attempt(t, {
      'cf-connecting-ip': '203.0.113.20',
      'x-vibecal-client-ip': '192.0.2.250',
    });
    expect(blocked.status).toBe(429);
  });

  it('Better Auth records the same client IP on the session', async () => {
    const res = await request(t.server)
      .post('/api/auth/sign-up/email')
      .set('Origin', t.config.webUrl)
      .set('cf-connecting-ip', '203.0.113.30')
      .set('x-forwarded-for', '198.51.100.30')
      .send({
        name: 'IP Host',
        email: 'ip-host@example.com',
        password: 'correct-horse-battery',
      });
    expect(res.status).toBe(200);
    const userId = (res.body as { user: { id: string } }).user.id;
    const row = t.database.db
      .select({ ip: session.ipAddress })
      .from(session)
      .where(eq(session.userId, userId))
      .get();
    expect(row?.ip).toBe('203.0.113.30');
  });
});
