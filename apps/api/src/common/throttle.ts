import { applyDecorators } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';

const MINUTE = 60_000;

/**
 * Rate limits per client IP (contract §7). The global ThrottlerGuard applies a
 * generous default to every route; public controllers tighten it.
 */
export const RATE_LIMITS = {
  default: { ttl: MINUTE, limit: 600 },
  public: { ttl: MINUTE, limit: 120 },
  booking: { ttl: MINUTE, limit: 10 },
} as const;

/** 120 requests/min per IP: public read endpoints. */
export const PublicRateLimit = (): MethodDecorator & ClassDecorator =>
  Throttle({ default: RATE_LIMITS.public });

/** 10 requests/min per IP: public booking writes (create, cancel, reschedule). */
export const BookingRateLimit = (): MethodDecorator & ClassDecorator =>
  Throttle({ default: RATE_LIMITS.booking });

/** Excludes a route from rate limiting (health checks). */
export const NoRateLimit = (): MethodDecorator & ClassDecorator =>
  applyDecorators(SkipThrottle());
