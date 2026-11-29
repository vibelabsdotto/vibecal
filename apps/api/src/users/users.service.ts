import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { notFound } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { googleConnections, user, type UserRow } from '../database/schema';
import type { UserDto } from './users.types';

@Injectable()
export class UsersService {
  constructor(private readonly database: DatabaseService) {}

  getMe(userId: string): UserDto {
    const row = this.database.db
      .select()
      .from(user)
      .where(eq(user.id, userId))
      .get();
    if (!row) throw notFound('User not found');
    return toUserDto(row, this.isGoogleConnected(userId));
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
}

export function toUserDto(row: UserRow, googleConnected: boolean): UserDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    username: row.username,
    timeZone: row.timeZone,
    locale: row.locale,
    timeFormat: row.timeFormat === 12 ? 12 : 24,
    weekStart: row.weekStart === 0 ? 0 : 1,
    googleConnected,
  };
}
