import { Logger } from '@nestjs/common';
import { TURNSTILE_VERIFY_URL, TurnstileClient } from './turnstile';

describe('TurnstileClient', () => {
  beforeAll(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  function client(response: Response | Error) {
    const calls: { url: string; body: string }[] = [];
    const turnstile = new TurnstileClient((url, init) => {
      calls.push({ url, body: init?.body as string });
      return response instanceof Error
        ? Promise.reject(response)
        : Promise.resolve(response);
    });
    return { turnstile, calls };
  }

  it('posts secret, token and client IP to siteverify', async () => {
    const { turnstile, calls } = client(
      new Response(JSON.stringify({ success: true }), { status: 200 }),
    );
    await expect(
      turnstile.verify('secret', 'token', '203.0.113.9'),
    ).resolves.toBe(true);
    expect(calls[0].url).toBe(TURNSTILE_VERIFY_URL);
    expect(Object.fromEntries(new URLSearchParams(calls[0].body))).toEqual({
      secret: 'secret',
      response: 'token',
      remoteip: '203.0.113.9',
    });
  });

  it('rejects failed checks, HTTP errors and network failures', async () => {
    const failed = client(
      new Response(
        JSON.stringify({
          success: false,
          'error-codes': ['invalid-input-response'],
        }),
        { status: 200 },
      ),
    );
    await expect(failed.turnstile.verify('s', 't', undefined)).resolves.toBe(
      false,
    );
    await expect(
      client(new Response('', { status: 500 })).turnstile.verify(
        's',
        't',
        undefined,
      ),
    ).resolves.toBe(false);
    await expect(
      client(new TypeError('fetch failed')).turnstile.verify(
        's',
        't',
        undefined,
      ),
    ).resolves.toBe(false);
  });
});
