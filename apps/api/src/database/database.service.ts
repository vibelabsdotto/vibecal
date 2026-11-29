import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Database from 'better-sqlite3';
import { BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { AppConfig } from '../config/app-config';
import { databaseSchema } from './schema';

export type Db = BetterSQLite3Database<typeof databaseSchema>;

/**
 * SQLite connection (contract §4): WAL, busy_timeout=5000, foreign_keys=ON.
 * Migrations from apps/api/drizzle/*.sql are applied in the constructor, so
 * every provider that injects this service sees a migrated database.
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly sqlite: Database.Database;
  readonly db: Db;

  constructor(config: AppConfig) {
    const path = config.databasePath;
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.sqlite = new Database(path);
    this.sqlite.pragma('journal_mode = WAL');
    this.sqlite.pragma('busy_timeout = 5000');
    this.sqlite.pragma('foreign_keys = ON');
    this.db = drizzle(this.sqlite, { schema: databaseSchema });
    runMigrations(this.sqlite);
  }

  /** `SELECT 1` readiness probe for /api/health. */
  ping(): boolean {
    try {
      this.sqlite.prepare('select 1').get();
      return true;
    } catch {
      return false;
    }
  }

  onModuleDestroy(): void {
    if (this.sqlite.open) this.sqlite.close();
  }
}

function migrationDirectory(): string {
  const candidates = [
    join(__dirname, '..', '..', 'drizzle'),
    join(__dirname, '..', '..', '..', 'drizzle'),
  ];
  const found = candidates.find((dir) => existsSync(dir));
  if (!found) throw new Error('drizzle/ migration directory not found');
  return found;
}

/**
 * Applies drizzle-kit generated SQL files in order, once each, recorded in
 * `__vibecal_migrations`. Statements are split on drizzle's breakpoints.
 */
export function runMigrations(sqlite: Database.Database): void {
  const dir = migrationDirectory();
  const files = readdirSync(dir)
    .filter((file) => /^\d+.*\.sql$/.test(file))
    .sort();
  sqlite.exec(`CREATE TABLE IF NOT EXISTS __vibecal_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`);
  const applied = sqlite.prepare(
    'select 1 from __vibecal_migrations where name = ?',
  );
  const record = sqlite.prepare(
    'insert into __vibecal_migrations (name, applied_at) values (?, ?)',
  );
  const apply = sqlite.transaction((file: string) => {
    const source = readFileSync(join(dir, file), 'utf8');
    for (const statement of source.split('--> statement-breakpoint')) {
      if (statement.trim()) sqlite.exec(statement);
    }
    record.run(file, new Date().toISOString());
  });
  for (const file of files) {
    if (!applied.get(file)) apply(file);
  }
  ensureAdmin(sqlite);
}

/**
 * Invariant of contract §3: an instance with users has an admin. Databases
 * from before roles (or that lost every admin outside the API) get their
 * earliest-created user promoted on start.
 */
export function ensureAdmin(sqlite: Database.Database): void {
  sqlite
    .prepare(
      `update user set role = 'admin'
       where id = (select id from user order by created_at, id limit 1)
         and not exists (select 1 from user where role = 'admin')`,
    )
    .run();
  sqlite
    .prepare(`update user set email_verified = 1 where role = 'admin'`)
    .run();
}
