import { Injectable } from '@nestjs/common';
import { and, eq, ne } from 'drizzle-orm';
import { badRequest, conflict, notFound } from '../common/api-error';
import { AppConfig } from '../config/app-config';
import { DatabaseService } from '../database/database.service';
import { googleConnections, user, type UserRow } from '../database/schema';
import type { UpdateMeDto } from './dto/update-me.dto';
import { deleteGoogleSignIn, signInAccountsOf } from './sign-in-methods';
import {
  isReservedUsername,
  USERNAME_MAX,
  USERNAME_MIN,
  USERNAME_PATTERN,
} from './username';
import type { SignInMethodsDto, UserDto } from './users.types';

@Injectable()
export class UsersService {
  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfig,
  ) {}

  getMe(userId: string): UserDto {
    const row = this.findById(userId);
    if (!row) throw notFound('User not found');
    return toUserDto(row, this.isGoogleConnected(userId));
  }

  /** `PATCH /me`: 400 on an invalid or reserved username, 409 when it is taken. */
  updateMe(userId: string, input: UpdateMeDto): UserDto {
    const current = this.findById(userId);
    if (!current) throw notFound('User not found');
    if (input.username !== undefined && input.username !== current.username) {
      this.assertUsernameAvailable(userId, input.username);
    }
    const changes: Partial<typeof user.$inferInsert> = {};
    if (input.name !== undefined) changes.name = input.name;
    if (input.username !== undefined) changes.username = input.username;
    if (input.timeZone !== undefined) changes.timeZone = input.timeZone;
    if (input.locale !== undefined) changes.locale = input.locale;
    if (input.timeFormat !== undefined) changes.timeFormat = input.timeFormat;
    if (input.weekStart !== undefined) changes.weekStart = input.weekStart;
    if (Object.keys(changes).length > 0) {
      this.database.db
        .update(user)
        .set({ ...changes, updatedAt: new Date() })
        .where(eq(user.id, userId))
        .run();
    }
    return this.getMe(userId);
  }

  getSignInMethods(userId: string): SignInMethodsDto {
    const accounts = signInAccountsOf(this.database.db, userId);
    return {
      password: accounts.hasPassword,
      google: {
        available: this.config.googleConfigured,
        linked: accounts.googleLinked,
        email: accounts.googleEmail,
      },
    };
  }

  /** Removes Google sign-in; refused while it is the only way to sign in. */
  unlinkGoogle(userId: string): SignInMethodsDto {
    const accounts = signInAccountsOf(this.database.db, userId);
    if (accounts.googleLinked && !accounts.hasPassword) {
      throw conflict(
        'Google is your only sign-in method. Without a password it cannot be unlinked.',
      );
    }
    deleteGoogleSignIn(this.database.db, userId);
    return this.getSignInMethods(userId);
  }

  findById(userId: string): UserRow | null {
    return (
      this.database.db.select().from(user).where(eq(user.id, userId)).get() ??
      null
    );
  }

  /** Exact (lowercase) username lookup for public pages; null when unknown. */
  findByUsername(username: string): UserRow | null {
    return (
      this.database.db
        .select()
        .from(user)
        .where(eq(user.username, username.toLowerCase()))
        .get() ?? null
    );
  }

  isGoogleConnected(userId: string): boolean {
    return (
      this.database.db
        .select({ id: googleConnections.id })
        .from(googleConnections)
        .where(
          and(
            eq(googleConnections.userId, userId),
            eq(googleConnections.status, 'active'),
          ),
        )
        .get() !== undefined
    );
  }

  private assertUsernameAvailable(userId: string, username: string): void {
    if (!USERNAME_PATTERN.test(username)) {
      throw badRequest('Validation failed', {
        username: [
          `username must be ${USERNAME_MIN}–${USERNAME_MAX} characters of a-z, 0-9 and -`,
        ],
      });
    }
    if (isReservedUsername(username)) {
      throw badRequest('Validation failed', {
        username: ['username is reserved'],
      });
    }
    const taken = this.database.db
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.username, username), ne(user.id, userId)))
      .get();
    if (taken) throw conflict('Username is already taken');
  }
}

export function toUserDto(row: UserRow, googleConnected: boolean): UserDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    username: row.username,
    role: row.role,
    timeZone: row.timeZone,
    locale: row.locale,
    timeFormat: row.timeFormat === 12 ? 12 : 24,
    weekStart: row.weekStart === 0 ? 0 : 1,
    googleConnected,
  };
}
