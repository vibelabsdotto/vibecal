import { Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { generateApiToken } from '../auth/api-token';
import { notFound } from '../common/api-error';
import { newId, nowIso } from '../common/ids';
import { DatabaseService } from '../database/database.service';
import { apiTokens, type ApiTokenRow } from '../database/schema';
import type { ApiTokenDto, CreatedApiTokenDto } from './tokens.types';

@Injectable()
export class TokensService {
  constructor(private readonly database: DatabaseService) {}

  list(userId: string): ApiTokenDto[] {
    return this.database.db
      .select()
      .from(apiTokens)
      .where(eq(apiTokens.userId, userId))
      .orderBy(desc(apiTokens.createdAt), desc(apiTokens.id))
      .all()
      .map(toApiTokenDto);
  }

  create(userId: string, name: string): CreatedApiTokenDto {
    const { token, hash, prefix } = generateApiToken();
    const row: ApiTokenRow = {
      id: newId(),
      userId,
      name,
      tokenHash: hash,
      prefix,
      createdAt: nowIso(),
      lastUsedAt: null,
    };
    this.database.db.insert(apiTokens).values(row).run();
    return { token, item: toApiTokenDto(row) };
  }

  remove(userId: string, id: string): void {
    const result = this.database.db
      .delete(apiTokens)
      .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId)))
      .run();
    if (result.changes === 0) throw notFound('Token not found');
  }
}

function toApiTokenDto(row: ApiTokenRow): ApiTokenDto {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  };
}
