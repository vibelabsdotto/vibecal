import { Inject, Injectable, Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Request } from 'express';
import { DatabaseService } from '../database/database.service';
import { apiTokens, user, type UserRow } from '../database/schema';
import { BETTER_AUTH } from './auth.constants';
import type { Auth } from './auth';
import { API_TOKEN_PATTERN, hashApiToken } from './api-token';
import type { AuthUser } from './auth.types';

/** `last_used_at` is written at most once per minute per token. */
const LAST_USED_THROTTLE_MS = 60_000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly lastUsedWrites = new Map<string, number>();

  constructor(
    private readonly database: DatabaseService,
    @Inject(BETTER_AUTH) private readonly auth: Auth,
  ) {}

  /** Session cookie first, then `Authorization: Bearer vcal_…`. */
  async authenticate(request: Request): Promise<AuthUser | null> {
    const header = request.header('authorization');
    if (header?.startsWith('Bearer ')) {
      return this.authenticateToken(header.slice(7).trim());
    }
    return this.authenticateSession(request);
  }

  private async authenticateSession(
    request: Request,
  ): Promise<AuthUser | null> {
    if (!request.headers.cookie) return null;
    try {
      const result = await this.auth.api.getSession({
        headers: toHeaders(request.headers),
      });
      if (!result?.user?.id) return null;
      return this.loadUser(result.user.id, 'session');
    } catch (error) {
      this.logger.debug(
        `session lookup failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private authenticateToken(token: string): AuthUser | null {
    if (!API_TOKEN_PATTERN.test(token)) return null;
    const row = this.database.db
      .select({ id: apiTokens.id, userId: apiTokens.userId })
      .from(apiTokens)
      .where(eq(apiTokens.tokenHash, hashApiToken(token)))
      .get();
    if (!row) return null;
    this.touchToken(row.id);
    return this.loadUser(row.userId, 'token');
  }

  private touchToken(id: string): void {
    const now = Date.now();
    const previous = this.lastUsedWrites.get(id);
    if (previous !== undefined && now - previous < LAST_USED_THROTTLE_MS)
      return;
    this.lastUsedWrites.set(id, now);
    this.database.db
      .update(apiTokens)
      .set({ lastUsedAt: new Date(now).toISOString() })
      .where(eq(apiTokens.id, id))
      .run();
  }

  private loadUser(id: string, via: AuthUser['via']): AuthUser | null {
    const row = this.database.db
      .select()
      .from(user)
      .where(eq(user.id, id))
      .get();
    return row ? toAuthUser(row, via) : null;
  }
}

export function toAuthUser(row: UserRow, via: AuthUser['via']): AuthUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    username: row.username,
    role: row.role,
    timeZone: row.timeZone,
    locale: row.locale,
    timeFormat: row.timeFormat,
    weekStart: row.weekStart,
    via,
  };
}

function toHeaders(incoming: Request['headers']): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming)) {
    if (Array.isArray(value)) headers.set(name, value.join(', '));
    else if (typeof value === 'string') headers.set(name, value);
  }
  return headers;
}
