import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runMigrations } from './database.service';

const DIR = join(__dirname, '..', '..', 'drizzle');
const BEFORE_ROLES = ['0000_init.sql', '0001_booking_guards.sql'];

/** A database as it was before `0002_admin_roles`, with the given users. */
function legacyDatabase(users: { id: string; createdAt: string }[]) {
  const sqlite = new Database(':memory:');
  sqlite.exec(
    'CREATE TABLE __vibecal_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)',
  );
  for (const file of BEFORE_ROLES) {
    const source = readFileSync(join(DIR, file), 'utf8');
    for (const statement of source.split('--> statement-breakpoint')) {
      if (statement.trim()) sqlite.exec(statement);
    }
    sqlite
      .prepare('insert into __vibecal_migrations values (?, ?)')
      .run(file, new Date().toISOString());
  }
  const insert = sqlite.prepare(
    `insert into user (id, name, email, email_verified, username, created_at, updated_at)
     values (?, ?, ?, 0, ?, ?, ?)`,
  );
  for (const u of users) {
    insert.run(
      u.id,
      u.id,
      `${u.id}@example.com`,
      u.id,
      u.createdAt,
      u.createdAt,
    );
  }
  return sqlite;
}

const roles = (sqlite: Database.Database) =>
  sqlite.prepare('select id, role from user order by id').all();

describe('admin promotion (migration 0002_admin_roles and start-up invariant)', () => {
  it('makes the earliest-created user admin on a database without admins', () => {
    const sqlite = legacyDatabase([
      { id: 'later', createdAt: '2026-11-20T10:00:00.000Z' },
      { id: 'owner', createdAt: '2026-11-01T08:00:00.000Z' },
      { id: 'newest', createdAt: '2026-11-28T10:00:00.000Z' },
    ]);
    runMigrations(sqlite);
    expect(roles(sqlite)).toEqual([
      { id: 'later', role: 'user' },
      { id: 'newest', role: 'user' },
      { id: 'owner', role: 'admin' },
    ]);
    expect(
      sqlite
        .prepare('select id, email_verified as v from user order by id')
        .all(),
    ).toEqual([
      { id: 'later', v: 0 },
      { id: 'newest', v: 0 },
      { id: 'owner', v: 1 },
    ]);
    expect(
      sqlite.prepare('select count(*) as n from instance_settings').get(),
    ).toEqual({ n: 0 });
    sqlite.close();
  });

  it('promotes on start even when 0002 was recorded without its update', () => {
    const sqlite = legacyDatabase([
      { id: 'owner', createdAt: '2026-11-01T08:00:00.000Z' },
      { id: 'later', createdAt: '2026-11-20T10:00:00.000Z' },
    ]);
    sqlite.exec("ALTER TABLE `user` ADD `role` text DEFAULT 'user' NOT NULL");
    sqlite.exec(
      'CREATE TABLE `instance_settings` (`id` integer PRIMARY KEY NOT NULL, `signup_open` integer NOT NULL, `updated_at` text NOT NULL)',
    );
    sqlite
      .prepare('insert into __vibecal_migrations values (?, ?)')
      .run('0002_admin_roles.sql', new Date().toISOString());
    runMigrations(sqlite);
    expect(roles(sqlite)).toEqual([
      { id: 'later', role: 'user' },
      { id: 'owner', role: 'admin' },
    ]);
    sqlite.close();
  });

  it('is a no-op on an empty database', () => {
    const sqlite = legacyDatabase([]);
    runMigrations(sqlite);
    expect(roles(sqlite)).toEqual([]);
    sqlite.close();
  });
});
