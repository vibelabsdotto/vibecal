import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, gt } from 'drizzle-orm';
import { BETTER_AUTH } from '../auth/auth.constants';
import type { Auth } from '../auth/auth';
import type { AuthUser } from '../auth/auth.types';
import { runAsAdminProvisioning } from '../auth/provisioning';
import { conflict, notFound } from '../common/api-error';
import { nowIso } from '../common/ids';
import { DatabaseService } from '../database/database.service';
import {
  bookings,
  googleConnections,
  user,
  type UserRow,
} from '../database/schema';
import { GoogleService } from '../google/google.service';
import {
  CREDENTIAL_PROVIDER,
  loadSignInAccounts,
} from '../users/sign-in-methods';
import type { AdminUserDto } from './admin.types';
import type { CreateAdminUserDto, UpdateAdminUserDto } from './dto/admin.dto';

@Injectable()
export class AdminService {
  constructor(
    private readonly database: DatabaseService,
    private readonly google: GoogleService,
    @Inject(BETTER_AUTH) private readonly auth: Auth,
  ) {}

  private get db() {
    return this.database.db;
  }

  listUsers(): AdminUserDto[] {
    const rows = this.db
      .select()
      .from(user)
      .orderBy(asc(user.createdAt), asc(user.id))
      .all();
    return this.toDtos(rows);
  }

  getUser(id: string): AdminUserDto {
    const row = this.findUser(id);
    if (!row) throw notFound('User not found');
    return this.toDtos([row])[0];
  }

  /**
   * Creates an account regardless of the sign-up gate through Better Auth's
   * create hooks (username, default schedule and event type, as on sign-up).
   * Without a password the person signs in with Google using that email.
   */
  async createUser(
    admin: AuthUser,
    input: CreateAdminUserDto,
  ): Promise<AdminUserDto> {
    if (this.findByEmail(input.email)) throw emailTaken();
    const context = await this.auth.$context;
    const passwordHash = input.password
      ? await context.password.hash(input.password)
      : null;
    const created = await runAsAdminProvisioning(
      { role: input.role ?? 'user' },
      async () => {
        const row = await context.internalAdapter
          .createUser(
            {
              name: input.name,
              email: input.email,
              emailVerified: false,
              timeZone: admin.timeZone,
              locale: admin.locale,
            },
            { method: 'admin' },
          )
          .catch((error: unknown) => {
            if (this.findByEmail(input.email)) throw emailTaken();
            throw error;
          });
        if (passwordHash) {
          await context.internalAdapter.linkAccount({
            userId: row.id,
            providerId: CREDENTIAL_PROVIDER,
            accountId: row.id,
            password: passwordHash,
          });
        }
        return row;
      },
    );
    return this.getUser(created.id);
  }

  updateUser(id: string, input: UpdateAdminUserDto): AdminUserDto {
    this.db.transaction((tx) => {
      const row = tx.select().from(user).where(eq(user.id, id)).get();
      if (!row) throw notFound('User not found');
      if (row.role === 'admin' && input.role === 'user') {
        assertNotLastAdmin(countAdmins(tx));
      }
      const changes: Partial<typeof user.$inferInsert> = {};
      if (input.name !== undefined) changes.name = input.name;
      if (input.role !== undefined) changes.role = input.role;
      if (Object.keys(changes).length === 0) return;
      tx.update(user)
        .set({ ...changes, updatedAt: new Date() })
        .where(eq(user.id, id))
        .run();
    });
    return this.getUser(id);
  }

  /** Revokes the calendar token best-effort, then deletes the user; their data cascades. */
  async deleteUser(admin: AuthUser, id: string): Promise<void> {
    const row = this.findUser(id);
    if (!row) throw notFound('User not found');
    if (row.id === admin.id) {
      throw conflict('You cannot delete your own account');
    }
    if (row.role === 'admin') assertNotLastAdmin(countAdmins(this.db));
    await this.google.disconnect(row.id);
    this.db.delete(user).where(eq(user.id, row.id)).run();
  }

  private findUser(id: string): UserRow | undefined {
    return this.db.select().from(user).where(eq(user.id, id)).get();
  }

  private findByEmail(email: string): UserRow | undefined {
    return this.db
      .select()
      .from(user)
      .where(eq(user.email, email.toLowerCase()))
      .get();
  }

  private toDtos(rows: UserRow[]): AdminUserDto[] {
    const ids = rows.map((row) => row.id);
    const accounts = loadSignInAccounts(this.db, ids);
    const connected = new Set(
      this.db
        .select({ userId: googleConnections.userId })
        .from(googleConnections)
        .where(eq(googleConnections.status, 'active'))
        .all()
        .map((row) => row.userId),
    );
    const upcoming = new Map(
      this.db
        .select({ userId: bookings.userId, n: count() })
        .from(bookings)
        .where(
          and(eq(bookings.status, 'accepted'), gt(bookings.endTime, nowIso())),
        )
        .groupBy(bookings.userId)
        .all()
        .map((row) => [row.userId, row.n]),
    );
    return rows.map((row) => {
      const signIn = accounts.get(row.id);
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        username: row.username,
        role: row.role,
        createdAt: row.createdAt.toISOString(),
        hasPassword: signIn?.hasPassword ?? false,
        googleSignInLinked: signIn?.googleLinked ?? false,
        calendarConnected: connected.has(row.id),
        upcomingBookings: upcoming.get(row.id) ?? 0,
      };
    });
  }
}

type DbLike = Pick<DatabaseService['db'], 'select'>;

function countAdmins(db: DbLike): number {
  return (
    db.select({ n: count() }).from(user).where(eq(user.role, 'admin')).get()
      ?.n ?? 0
  );
}

function assertNotLastAdmin(admins: number): void {
  if (admins <= 1) {
    throw conflict('At least one admin must remain');
  }
}

const emailTaken = () => conflict('A user with this email already exists');
