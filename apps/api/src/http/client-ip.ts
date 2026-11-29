import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { isIP } from 'node:net';

/**
 * Request header the API itself sets to the resolved client IP. Every client
 * value is overwritten, so rate limits (Nest throttler, Better Auth) and
 * Turnstile can trust it.
 */
export const RESOLVED_CLIENT_IP_HEADER = 'x-vibecal-client-ip';

type IpRequest = Pick<Request, 'headers' | 'ip'>;

/**
 * The client IP of a request (contract §10 `CLIENT_IP_HEADER`): the first
 * valid address in `header` when configured (e.g. `cf-connecting-ip`), else
 * Express' `req.ip` (rightmost untrusted `X-Forwarded-For` hop). Falls back
 * to `req.ip` when the configured header is missing or not an IP address.
 */
export function resolveClientIp(
  req: IpRequest,
  header: string | null,
): string | undefined {
  if (header) {
    const raw = req.headers[header];
    const value = (Array.isArray(raw) ? raw[0] : raw)?.split(',')[0]?.trim();
    if (value && isIP(value)) return value;
  }
  return req.ip;
}

/** Express middleware that writes `RESOLVED_CLIENT_IP_HEADER`. */
export function clientIpMiddleware(header: string | null) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const ip = resolveClientIp(req, header);
    if (ip) req.headers[RESOLVED_CLIENT_IP_HEADER] = ip;
    else delete req.headers[RESOLVED_CLIENT_IP_HEADER];
    next();
  };
}

/** The resolved client IP of a request that passed `clientIpMiddleware`. */
export function clientIpOf(req: IpRequest): string | undefined {
  const value = req.headers[RESOLVED_CLIENT_IP_HEADER];
  return (Array.isArray(value) ? value[0] : value) ?? req.ip;
}

/** Throttler tracker: one bucket per resolved client IP. */
export function throttlerTracker(
  req: Record<string, unknown>,
): Promise<string> {
  const headers = isHeaderBag(req.headers) ? req.headers : {};
  const ip = typeof req.ip === 'string' ? req.ip : undefined;
  return Promise.resolve(clientIpOf({ headers, ip }) ?? 'unknown');
}

function isHeaderBag(value: unknown): value is Request['headers'] {
  return typeof value === 'object' && value !== null;
}

/** `@ClientIp()` handler parameter: the resolved client IP. */
export const ClientIp = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | undefined =>
    clientIpOf(context.switchToHttp().getRequest<Request>()),
);
