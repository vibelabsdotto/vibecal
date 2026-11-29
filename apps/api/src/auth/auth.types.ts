import type { Request } from 'express';
import type { UserRole } from '../database/schema';

/** The authenticated host as seen by controllers via `@CurrentUser()`. */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  username: string;
  role: UserRole;
  timeZone: string;
  locale: 'de' | 'en';
  timeFormat: number;
  weekStart: number;
  /** How the request authenticated. */
  via: 'session' | 'token';
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}
