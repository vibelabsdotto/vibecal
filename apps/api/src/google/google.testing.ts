import request from 'supertest';
import type { TestApp, TestUser } from '../testing/test-app';
import { FakeGoogleClient } from './fake-google-client';
import { GoogleClient } from './google-client';

/** The app's FakeGoogleClient; the app must run with GOOGLE_MODE=fake. */
export function fakeGoogle(t: TestApp): FakeGoogleClient {
  const client = t.app.get(GoogleClient);
  if (!(client instanceof FakeGoogleClient)) {
    throw new Error('test app does not run with GOOGLE_MODE=fake');
  }
  return client;
}

/** Path + query of the fake consent URL, which points straight at the callback. */
export async function connectPath(t: TestApp, host: TestUser): Promise<string> {
  const res = await request(t.server)
    .post('/api/v1/google/connect')
    .set('Cookie', host.cookie);
  if (res.status !== 200) throw new Error(`connect failed: ${res.status}`);
  const url = new URL((res.body as { url: string }).url);
  if (`${url.origin}${url.pathname}` !== t.config.googleRedirectUri) {
    throw new Error(`unexpected consent URL ${url.href}`);
  }
  return `${url.pathname}${url.search}`;
}

/** Runs the fake OAuth round trip for `host`; returns the redirect location. */
export async function connectGoogle(
  t: TestApp,
  host: TestUser,
): Promise<string> {
  const res = await request(t.server)
    .get(await connectPath(t, host))
    .set('Cookie', host.cookie);
  return String(res.headers.location);
}
