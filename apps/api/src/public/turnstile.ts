import { Logger } from '@nestjs/common';
import type { FetchLike } from '../google/google-client';

export const TURNSTILE_VERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Cloudflare Turnstile server-side check (contract §7, optional via
 * `TURNSTILE_SECRET_KEY`). The DI token is this class; tests override it.
 */
export class TurnstileClient {
  private readonly logger = new Logger(TurnstileClient.name);

  constructor(
    private readonly fetch: FetchLike = (input, init) =>
      globalThis.fetch(input, init),
    private readonly timeoutMs = 5_000,
  ) {}

  /** True only when Cloudflare confirms the token; any failure is false. */
  async verify(
    secret: string,
    token: string,
    remoteIp: string | undefined,
  ): Promise<boolean> {
    const body = new URLSearchParams({ secret, response: token });
    if (remoteIp) body.set('remoteip', remoteIp);
    try {
      const response = await this.fetch(TURNSTILE_VERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        this.logger.warn(`Turnstile siteverify answered ${response.status}`);
        return false;
      }
      const result = (await response.json()) as { success?: unknown };
      return result.success === true;
    } catch (error) {
      this.logger.warn(
        `Turnstile siteverify failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }
}
