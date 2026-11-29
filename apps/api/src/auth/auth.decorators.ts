import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { AuthenticatedRequest, AuthUser } from './auth.types';

export const IS_PUBLIC_KEY = 'vibecal:isPublic';
export const IS_ADMIN_KEY = 'vibecal:isAdmin';

/** Opts a controller or handler out of the global AuthGuard. */
export const Public = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Restricts a controller or handler to admins (session or API token of a
 * user with `role = 'admin'`); everyone else gets `403 forbidden`.
 */
export const AdminOnly = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_ADMIN_KEY, true);

/**
 * The authenticated user (session cookie or Bearer token). Only valid on
 * routes guarded by the global AuthGuard, i.e. not marked `@Public()`.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => {
    const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
    if (!user) throw new Error('@CurrentUser() used on a public route');
    return user;
  },
);
