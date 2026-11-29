import type { Request } from 'express';
import {
  clientIpMiddleware,
  RESOLVED_CLIENT_IP_HEADER,
  resolveClientIp,
} from './client-ip';

const req = (headers: Record<string, string>, ip = '10.0.0.5') =>
  ({ headers, ip }) as unknown as Request;

describe('resolveClientIp', () => {
  it('uses req.ip (X-Forwarded-For through trust proxy) by default', () => {
    expect(
      resolveClientIp(req({ 'cf-connecting-ip': '203.0.113.9' }), null),
    ).toBe('10.0.0.5');
  });

  it('reads the configured header and ignores X-Forwarded-For', () => {
    expect(
      resolveClientIp(
        req({
          'cf-connecting-ip': '203.0.113.9',
          'x-forwarded-for': '198.51.100.1',
        }),
        'cf-connecting-ip',
      ),
    ).toBe('203.0.113.9');
    expect(
      resolveClientIp(
        req({ 'x-real-ip': '2001:db8::1, 10.0.0.1' }),
        'x-real-ip',
      ),
    ).toBe('2001:db8::1');
  });

  it('falls back to req.ip when the header is missing or not an IP', () => {
    expect(resolveClientIp(req({}), 'cf-connecting-ip')).toBe('10.0.0.5');
    expect(
      resolveClientIp(
        req({ 'cf-connecting-ip': 'not-an-ip' }),
        'cf-connecting-ip',
      ),
    ).toBe('10.0.0.5');
  });

  it('the middleware overwrites a client-supplied resolved header', () => {
    const request = req({
      [RESOLVED_CLIENT_IP_HEADER]: '1.1.1.1',
      'cf-connecting-ip': '203.0.113.9',
    });
    clientIpMiddleware('cf-connecting-ip')(request, {} as never, () => {});
    expect(request.headers[RESOLVED_CLIENT_IP_HEADER]).toBe('203.0.113.9');
  });
});
