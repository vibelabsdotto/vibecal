import { Injectable } from '@nestjs/common';
import { and, asc, eq, ne } from 'drizzle-orm';
import { badRequest, conflict, notFound } from '../common/api-error';
import { newId, nowIso } from '../common/ids';
import { AppConfig } from '../config/app-config';
import { DatabaseService } from '../database/database.service';
import { eventTypes, type EventTypeRow } from '../database/schema';
import { SchedulesService } from '../schedules/schedules.service';
import type {
  CreateEventTypeDto,
  UpdateEventTypeDto,
} from './dto/event-type.dto';
import type { EventTypeDto } from './event-types.types';
import { pickSlug, slugifyTitle } from './slug';

/** The owner fields needed to scope queries and build `bookingUrl`. */
export interface EventTypeOwner {
  id: string;
  username: string;
}

@Injectable()
export class EventTypesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfig,
    private readonly schedules: SchedulesService,
  ) {}

  list(owner: EventTypeOwner): EventTypeDto[] {
    return this.listForUser(owner.id).map((row) => this.toDto(row, owner));
  }

  get(owner: EventTypeOwner, id: string): EventTypeDto {
    return this.toDto(this.require(owner.id, id), owner);
  }

  /** Without `slug`, the slug is derived from the title and deduped (`-2`, `-3`, …). */
  create(owner: EventTypeOwner, input: CreateEventTypeDto): EventTypeDto {
    this.assertScheduleOwned(owner.id, input.scheduleId);
    let slug: string;
    if (input.slug !== undefined) {
      this.assertSlugFree(owner.id, input.slug);
      slug = input.slug;
    } else {
      slug = pickSlug(slugifyTitle(input.title), (candidate) =>
        this.slugTaken(owner.id, candidate),
      );
    }
    const now = nowIso();
    const id = newId();
    this.database.db
      .insert(eventTypes)
      .values({
        id,
        userId: owner.id,
        slug,
        title: input.title,
        description: input.description,
        durationMinutes: input.durationMinutes,
        slotIntervalMinutes: input.slotIntervalMinutes ?? null,
        bufferBeforeMinutes: input.bufferBeforeMinutes,
        bufferAfterMinutes: input.bufferAfterMinutes,
        minimumNoticeMinutes: input.minimumNoticeMinutes,
        bookingWindowDays: input.bookingWindowDays,
        scheduleId: input.scheduleId ?? null,
        hidden: input.hidden,
        position: input.position,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    return this.get(owner, id);
  }

  update(
    owner: EventTypeOwner,
    id: string,
    input: UpdateEventTypeDto,
  ): EventTypeDto {
    this.require(owner.id, id);
    this.assertScheduleOwned(owner.id, input.scheduleId);
    if (input.slug !== undefined) this.assertSlugFree(owner.id, input.slug, id);
    const changes: Partial<typeof eventTypes.$inferInsert> = {
      title: input.title,
      slug: input.slug,
      description: input.description,
      durationMinutes: input.durationMinutes,
      slotIntervalMinutes: input.slotIntervalMinutes,
      bufferBeforeMinutes: input.bufferBeforeMinutes,
      bufferAfterMinutes: input.bufferAfterMinutes,
      minimumNoticeMinutes: input.minimumNoticeMinutes,
      bookingWindowDays: input.bookingWindowDays,
      scheduleId: input.scheduleId,
      hidden: input.hidden,
      position: input.position,
    };
    this.database.db
      .update(eventTypes)
      .set({ ...changes, updatedAt: nowIso() })
      .where(and(eq(eventTypes.id, id), eq(eventTypes.userId, owner.id)))
      .run();
    return this.get(owner, id);
  }

  remove(userId: string, id: string): void {
    this.require(userId, id);
    this.database.db
      .delete(eventTypes)
      .where(and(eq(eventTypes.id, id), eq(eventTypes.userId, userId)))
      .run();
  }

  /** A user's event types ordered by position, createdAt. `includeHidden: false` drops hidden ones. */
  listForUser(
    userId: string,
    { includeHidden = true }: { includeHidden?: boolean } = {},
  ): EventTypeRow[] {
    return this.database.db
      .select()
      .from(eventTypes)
      .where(
        and(
          eq(eventTypes.userId, userId),
          includeHidden ? undefined : eq(eventTypes.hidden, false),
        ),
      )
      .orderBy(
        asc(eventTypes.position),
        asc(eventTypes.createdAt),
        asc(eventTypes.id),
      )
      .all();
  }

  /** Owner-scoped lookup; null for unknown or foreign ids. */
  findById(userId: string, id: string): EventTypeRow | null {
    return (
      this.database.db
        .select()
        .from(eventTypes)
        .where(and(eq(eventTypes.id, id), eq(eventTypes.userId, userId)))
        .get() ?? null
    );
  }

  /** Lookup by slug within one user (hidden types included). */
  findBySlug(userId: string, slug: string): EventTypeRow | null {
    return (
      this.database.db
        .select()
        .from(eventTypes)
        .where(and(eq(eventTypes.userId, userId), eq(eventTypes.slug, slug)))
        .get() ?? null
    );
  }

  /** `${WEB_URL}/{username}/{slug}` (contract §7). */
  bookingUrl(username: string, slug: string): string {
    return `${this.config.webUrl}/${username}/${slug}`;
  }

  toDto(
    row: EventTypeRow,
    owner: Pick<EventTypeOwner, 'username'>,
  ): EventTypeDto {
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      durationMinutes: row.durationMinutes,
      slotIntervalMinutes: row.slotIntervalMinutes,
      bufferBeforeMinutes: row.bufferBeforeMinutes,
      bufferAfterMinutes: row.bufferAfterMinutes,
      minimumNoticeMinutes: row.minimumNoticeMinutes,
      bookingWindowDays: row.bookingWindowDays,
      scheduleId: row.scheduleId,
      hidden: row.hidden,
      position: row.position,
      bookingUrl: this.bookingUrl(owner.username, row.slug),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private require(userId: string, id: string): EventTypeRow {
    const row = this.findById(userId, id);
    if (!row) throw notFound('Event type not found');
    return row;
  }

  private slugTaken(userId: string, slug: string, exceptId?: string): boolean {
    return (
      this.database.db
        .select({ id: eventTypes.id })
        .from(eventTypes)
        .where(
          and(
            eq(eventTypes.userId, userId),
            eq(eventTypes.slug, slug),
            exceptId ? ne(eventTypes.id, exceptId) : undefined,
          ),
        )
        .get() !== undefined
    );
  }

  private assertSlugFree(
    userId: string,
    slug: string,
    exceptId?: string,
  ): void {
    if (this.slugTaken(userId, slug, exceptId)) {
      throw conflict('An event type with this slug already exists', {
        slug: ['slug is already in use'],
      });
    }
  }

  private assertScheduleOwned(
    userId: string,
    scheduleId: string | null | undefined,
  ): void {
    if (scheduleId == null) return;
    if (!this.schedules.findById(userId, scheduleId)) {
      throw badRequest('Validation failed', {
        scheduleId: ['schedule not found'],
      });
    }
  }
}
