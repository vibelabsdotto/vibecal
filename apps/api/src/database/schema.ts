import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { account, session, user, verification } from './auth-schema';

export { account, session, user, verification } from './auth-schema';

/**
 * Application tables (contract §4). IDs are UUID v4 TEXT generated in the app
 * (`newId()`), timestamps ISO-8601 UTC TEXT (`nowIso()`), booleans INTEGER 0/1.
 */

/** Singleton row (`id = 1`) with instance-wide settings set by admins. */
export const instanceSettings = sqliteTable(
  'instance_settings',
  {
    id: integer('id').primaryKey(),
    signupOpen: integer('signup_open', { mode: 'boolean' }).notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [check('instance_settings_singleton_check', sql`${table.id} = 1`)],
);

export const googleConnections = sqliteTable('google_connections', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: 'cascade' }),
  googleEmail: text('google_email').notNull(),
  accessTokenEnc: text('access_token_enc').notNull(),
  refreshTokenEnc: text('refresh_token_enc').notNull(),
  expiresAt: text('expires_at').notNull(),
  scope: text('scope').notNull(),
  targetCalendarId: text('target_calendar_id').notNull().default('primary'),
  status: text('status', { enum: ['active', 'invalid'] })
    .notNull()
    .default('active'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const googleCalendars = sqliteTable(
  'google_calendars',
  {
    id: text('id').primaryKey(),
    connectionId: text('connection_id')
      .notNull()
      .references(() => googleConnections.id, { onDelete: 'cascade' }),
    calendarId: text('calendar_id').notNull(),
    summary: text('summary').notNull(),
    isPrimary: integer('is_primary', { mode: 'boolean' })
      .notNull()
      .default(false),
    accessRole: text('access_role').notNull(),
    checkConflicts: integer('check_conflicts', { mode: 'boolean' })
      .notNull()
      .default(false),
  },
  (table) => [
    uniqueIndex('google_calendars_connection_calendar_uidx').on(
      table.connectionId,
      table.calendarId,
    ),
  ],
);

export const schedules = sqliteTable(
  'schedules',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    timeZone: text('time_zone').notNull(),
    isDefault: integer('is_default', { mode: 'boolean' })
      .notNull()
      .default(false),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('schedules_user_id_idx').on(table.userId)],
);

export const scheduleRules = sqliteTable(
  'schedule_rules',
  {
    id: text('id').primaryKey(),
    scheduleId: text('schedule_id')
      .notNull()
      .references(() => schedules.id, { onDelete: 'cascade' }),
    weekday: integer('weekday').notNull(),
    startMinute: integer('start_minute').notNull(),
    endMinute: integer('end_minute').notNull(),
  },
  (table) => [
    index('schedule_rules_schedule_id_idx').on(table.scheduleId),
    check(
      'schedule_rules_weekday_check',
      sql`${table.weekday} between 0 and 6`,
    ),
    check(
      'schedule_rules_minutes_check',
      sql`${table.startMinute} >= 0 and ${table.endMinute} <= 1440 and ${table.startMinute} < ${table.endMinute}`,
    ),
  ],
);

export const scheduleOverrides = sqliteTable(
  'schedule_overrides',
  {
    id: text('id').primaryKey(),
    scheduleId: text('schedule_id')
      .notNull()
      .references(() => schedules.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    startMinute: integer('start_minute'),
    endMinute: integer('end_minute'),
  },
  (table) => [
    index('schedule_overrides_schedule_date_idx').on(
      table.scheduleId,
      table.date,
    ),
  ],
);

export const eventTypes = sqliteTable(
  'event_types',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    durationMinutes: integer('duration_minutes').notNull(),
    slotIntervalMinutes: integer('slot_interval_minutes'),
    bufferBeforeMinutes: integer('buffer_before_minutes').notNull().default(0),
    bufferAfterMinutes: integer('buffer_after_minutes').notNull().default(0),
    minimumNoticeMinutes: integer('minimum_notice_minutes')
      .notNull()
      .default(120),
    bookingWindowDays: integer('booking_window_days').notNull().default(60),
    scheduleId: text('schedule_id').references(() => schedules.id, {
      onDelete: 'set null',
    }),
    hidden: integer('hidden', { mode: 'boolean' }).notNull().default(false),
    position: integer('position').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('event_types_user_slug_uidx').on(table.userId, table.slug),
  ],
);

export const bookings = sqliteTable(
  'bookings',
  {
    id: text('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    eventTypeId: text('event_type_id').references(() => eventTypes.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    attendeeName: text('attendee_name').notNull(),
    attendeeEmail: text('attendee_email').notNull(),
    attendeeTimeZone: text('attendee_time_zone').notNull(),
    attendeeLocale: text('attendee_locale', { enum: ['de', 'en'] })
      .notNull()
      .default('de'),
    notes: text('notes').notNull().default(''),
    status: text('status', { enum: ['accepted', 'cancelled'] })
      .notNull()
      .default('accepted'),
    googleCalendarId: text('google_calendar_id'),
    googleEventId: text('google_event_id'),
    meetUrl: text('meet_url'),
    cancellationReason: text('cancellation_reason').notNull().default(''),
    cancelledBy: text('cancelled_by', { enum: ['host', 'attendee'] }),
    rescheduleCount: integer('reschedule_count').notNull().default(0),
    googleSyncPending: integer('google_sync_pending', { mode: 'boolean' })
      .notNull()
      .default(false),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('bookings_user_start_idx').on(table.userId, table.startTime),
    index('bookings_user_created_idx').on(table.userId, table.createdAt),
  ],
);

export const apiTokens = sqliteTable(
  'api_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    prefix: text('prefix').notNull(),
    createdAt: text('created_at').notNull(),
    lastUsedAt: text('last_used_at'),
  },
  (table) => [index('api_tokens_user_id_idx').on(table.userId)],
);

export const databaseSchema = {
  user,
  session,
  account,
  verification,
  instanceSettings,
  googleConnections,
  googleCalendars,
  schedules,
  scheduleRules,
  scheduleOverrides,
  eventTypes,
  bookings,
  apiTokens,
};

export type UserRow = typeof user.$inferSelect;
export type UserRole = UserRow['role'];
export type GoogleConnectionRow = typeof googleConnections.$inferSelect;
export type GoogleCalendarRow = typeof googleCalendars.$inferSelect;
export type ScheduleRow = typeof schedules.$inferSelect;
export type ScheduleRuleRow = typeof scheduleRules.$inferSelect;
export type ScheduleOverrideRow = typeof scheduleOverrides.$inferSelect;
export type EventTypeRow = typeof eventTypes.$inferSelect;
export type BookingRow = typeof bookings.$inferSelect;
export type ApiTokenRow = typeof apiTokens.$inferSelect;
