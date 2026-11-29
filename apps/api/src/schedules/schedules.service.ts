import { Injectable } from '@nestjs/common';
import { and, asc, eq, gte, inArray, lte, ne } from 'drizzle-orm';
import { conflict, notFound } from '../common/api-error';
import { newId, nowIso } from '../common/ids';
import { formatTime } from '../common/time';
import { DatabaseService, type Db } from '../database/database.service';
import {
  scheduleOverrides,
  scheduleRules,
  schedules,
  type ScheduleRow,
} from '../database/schema';
import type { CreateScheduleDto, ReplaceScheduleDto } from './dto/schedule.dto';
import {
  compareOverrides,
  compareRules,
  normalizeScheduleIntervals,
  type OverrideInterval,
  type RuleInterval,
} from './schedule-intervals';
import type { EffectiveSchedule, ScheduleDto } from './schedules.types';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

@Injectable()
export class SchedulesService {
  constructor(private readonly database: DatabaseService) {}

  list(userId: string): ScheduleDto[] {
    const rows = this.database.db
      .select()
      .from(schedules)
      .where(eq(schedules.userId, userId))
      .orderBy(asc(schedules.createdAt), asc(schedules.id))
      .all();
    return this.toDtos(rows);
  }

  get(userId: string, id: string): ScheduleDto {
    return this.toDtos([this.require(userId, id)])[0];
  }

  /** The first schedule of a user always becomes the default. */
  create(userId: string, input: CreateScheduleDto): ScheduleDto {
    const intervals = normalizeScheduleIntervals({
      rules: input.rules ?? [],
      overrides: input.overrides ?? [],
    });
    const hasDefault = this.findDefault(userId) !== null;
    const isDefault = input.isDefault === true || !hasDefault;
    const id = newId();
    const now = nowIso();
    this.database.db.transaction((tx) => {
      if (isDefault) this.unsetDefaults(tx, userId);
      tx.insert(schedules)
        .values({
          id,
          userId,
          name: input.name,
          timeZone: input.timeZone,
          isDefault,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      this.insertIntervals(tx, id, intervals.rules, intervals.overrides);
    });
    return this.get(userId, id);
  }

  /**
   * Full replace inside one transaction. Setting `isDefault: true` makes it
   * the only default; `isDefault: false` on the current default is a 409
   * (another schedule has to become the default instead).
   */
  replace(userId: string, id: string, input: ReplaceScheduleDto): ScheduleDto {
    const current = this.require(userId, id);
    const intervals = normalizeScheduleIntervals(input);
    if (current.isDefault && !input.isDefault) {
      throw conflict(
        'This is the default schedule; make another schedule the default instead',
      );
    }
    this.database.db.transaction((tx) => {
      if (input.isDefault && !current.isDefault) {
        this.unsetDefaults(tx, userId);
      }
      tx.update(schedules)
        .set({
          name: input.name,
          timeZone: input.timeZone,
          isDefault: input.isDefault,
          updatedAt: nowIso(),
        })
        .where(and(eq(schedules.id, id), eq(schedules.userId, userId)))
        .run();
      tx.delete(scheduleRules).where(eq(scheduleRules.scheduleId, id)).run();
      tx.delete(scheduleOverrides)
        .where(eq(scheduleOverrides.scheduleId, id))
        .run();
      this.insertIntervals(tx, id, intervals.rules, intervals.overrides);
    });
    return this.get(userId, id);
  }

  /** 409 for the default or the last schedule; event types fall back to the default (SET NULL). */
  remove(userId: string, id: string): void {
    const current = this.require(userId, id);
    if (current.isDefault) {
      throw conflict(
        'The default schedule cannot be deleted; make another schedule the default first',
      );
    }
    const others = this.database.db
      .select({ id: schedules.id })
      .from(schedules)
      .where(and(eq(schedules.userId, userId), ne(schedules.id, id)))
      .get();
    if (!others) throw conflict('The last schedule cannot be deleted');
    this.database.db
      .delete(schedules)
      .where(and(eq(schedules.id, id), eq(schedules.userId, userId)))
      .run();
  }

  /** Owner-scoped lookup; null for unknown or foreign ids. */
  findById(userId: string, id: string): ScheduleRow | null {
    return (
      this.database.db
        .select()
        .from(schedules)
        .where(and(eq(schedules.id, id), eq(schedules.userId, userId)))
        .get() ?? null
    );
  }

  findDefault(userId: string): ScheduleRow | null {
    return (
      this.database.db
        .select()
        .from(schedules)
        .where(and(eq(schedules.userId, userId), eq(schedules.isDefault, true)))
        .get() ?? null
    );
  }

  /**
   * The schedule an event type books against, in minutes: `scheduleId` when
   * it belongs to the user, else the user's default schedule. `range`
   * (inclusive `YYYY-MM-DD`) limits the returned overrides. Null only if the
   * user has no schedule at all.
   */
  getEffectiveSchedule(
    userId: string,
    scheduleId: string | null,
    range?: { from: string; to: string },
  ): EffectiveSchedule | null {
    const row =
      (scheduleId ? this.findById(userId, scheduleId) : null) ??
      this.findDefault(userId);
    if (!row) return null;
    const rules = this.database.db
      .select({
        weekday: scheduleRules.weekday,
        startMinute: scheduleRules.startMinute,
        endMinute: scheduleRules.endMinute,
      })
      .from(scheduleRules)
      .where(eq(scheduleRules.scheduleId, row.id))
      .all()
      .sort(compareRules);
    const overrides = this.database.db
      .select({
        date: scheduleOverrides.date,
        startMinute: scheduleOverrides.startMinute,
        endMinute: scheduleOverrides.endMinute,
      })
      .from(scheduleOverrides)
      .where(
        and(
          eq(scheduleOverrides.scheduleId, row.id),
          range ? gte(scheduleOverrides.date, range.from) : undefined,
          range ? lte(scheduleOverrides.date, range.to) : undefined,
        ),
      )
      .all()
      .sort(compareOverrides);
    return { id: row.id, timeZone: row.timeZone, rules, overrides };
  }

  private require(userId: string, id: string): ScheduleRow {
    const row = this.findById(userId, id);
    if (!row) throw notFound('Schedule not found');
    return row;
  }

  private unsetDefaults(tx: Tx, userId: string): void {
    tx.update(schedules)
      .set({ isDefault: false, updatedAt: nowIso() })
      .where(and(eq(schedules.userId, userId), eq(schedules.isDefault, true)))
      .run();
  }

  private insertIntervals(
    tx: Tx,
    scheduleId: string,
    rules: RuleInterval[],
    overrides: OverrideInterval[],
  ): void {
    if (rules.length > 0) {
      tx.insert(scheduleRules)
        .values(rules.map((rule) => ({ id: newId(), scheduleId, ...rule })))
        .run();
    }
    if (overrides.length > 0) {
      tx.insert(scheduleOverrides)
        .values(
          overrides.map((override) => ({
            id: newId(),
            scheduleId,
            ...override,
          })),
        )
        .run();
    }
  }

  private toDtos(rows: ScheduleRow[]): ScheduleDto[] {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const rules = this.database.db
      .select()
      .from(scheduleRules)
      .where(inArray(scheduleRules.scheduleId, ids))
      .all()
      .sort(compareRules);
    const overrides = this.database.db
      .select()
      .from(scheduleOverrides)
      .where(inArray(scheduleOverrides.scheduleId, ids))
      .all()
      .sort(compareOverrides);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      timeZone: row.timeZone,
      isDefault: row.isDefault,
      rules: rules
        .filter((rule) => rule.scheduleId === row.id)
        .map((rule) => ({
          weekday: rule.weekday,
          start: formatTime(rule.startMinute),
          end: formatTime(rule.endMinute),
        })),
      overrides: overrides
        .filter((override) => override.scheduleId === row.id)
        .map((override) => ({
          date: override.date,
          start:
            override.startMinute === null
              ? null
              : formatTime(override.startMinute),
          end:
            override.endMinute === null ? null : formatTime(override.endMinute),
        })),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
  }
}
