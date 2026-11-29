import request from 'supertest';
import { eq } from 'drizzle-orm';
import { API_TOKEN_PATTERN, hashApiToken } from '../auth/api-token';
import { apiTokens } from '../database/schema';
import {
  createTestApp,
  signUpUser,
  type TestApp,
  type TestUser,
} from '../testing/test-app';

describe('API tokens (e2e)', () => {
  let t: TestApp;
  let a: TestUser;
  let b: TestUser;

  beforeAll(async () => {
    t = await createTestApp();
    a = await signUpUser(t, { email: 'a@example.com' });
    b = await signUpUser(t, { email: 'b@example.com' });
  });

  afterAll(async () => {
    await t.close();
  });

  it('creates a token once in plaintext, lists it without secrets, authenticates and revokes', async () => {
    const created = await request(t.server)
      .post('/api/v1/tokens')
      .set('Cookie', a.cookie)
      .send({ name: '  laptop cli ' });
    expect(created.status).toBe(201);
    const token = created.body.token as string;
    expect(token).toMatch(API_TOKEN_PATTERN);
    expect(created.body.item).toEqual({
      id: expect.any(String),
      name: 'laptop cli',
      prefix: token.slice(0, 12),
      createdAt: expect.any(String),
      lastUsedAt: null,
    });
    const stored = t.database.db
      .select()
      .from(apiTokens)
      .where(eq(apiTokens.id, created.body.item.id))
      .get();
    expect(stored?.tokenHash).toBe(hashApiToken(token));

    const me = await request(t.server)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.id).toBe(a.id);

    const list = await request(t.server)
      .get('/api/v1/tokens')
      .set('Authorization', `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].id).toBe(created.body.item.id);
    expect(list.body.items[0].lastUsedAt).toEqual(expect.any(String));
    expect(JSON.stringify(list.body)).not.toContain(token);
    expect(JSON.stringify(list.body)).not.toContain(stored!.tokenHash);
    expect(Object.keys(list.body.items[0]).sort()).toEqual([
      'createdAt',
      'id',
      'lastUsedAt',
      'name',
      'prefix',
    ]);

    const revoked = await request(t.server)
      .delete(`/api/v1/tokens/${created.body.item.id}`)
      .set('Cookie', a.cookie);
    expect(revoked.status).toBe(204);

    const after = await request(t.server)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${token}`);
    expect(after.status).toBe(401);
    expect(after.body.error).toBe('unauthorized');
  });

  it('validates the name', async () => {
    for (const body of [{}, { name: '   ' }, { name: 'x'.repeat(101) }]) {
      const res = await request(t.server)
        .post('/api/v1/tokens')
        .set('Cookie', a.cookie)
        .send(body);
      expect(res.status).toBe(400);
      expect(res.body.details).toHaveProperty('name');
    }
  });

  it("isolates users: B cannot see or delete A's token", async () => {
    const created = await request(t.server)
      .post('/api/v1/tokens')
      .set('Cookie', a.cookie)
      .send({ name: 'a-token' });
    const id = created.body.item.id as string;

    const listB = await request(t.server)
      .get('/api/v1/tokens')
      .set('Cookie', b.cookie);
    expect(listB.body.items.map((i: { id: string }) => i.id)).not.toContain(id);

    const deleteB = await request(t.server)
      .delete(`/api/v1/tokens/${id}`)
      .set('Cookie', b.cookie);
    expect(deleteB.status).toBe(404);
    expect(deleteB.body.error).toBe('not_found');

    const stillValid = await request(t.server)
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${created.body.token}`);
    expect(stillValid.status).toBe(200);
  });
});
