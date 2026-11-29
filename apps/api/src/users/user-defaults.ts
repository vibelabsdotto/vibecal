import { newId, nowIso } from '../common/ids';
import type { Db } from '../database/database.service';
import { eventTypes, scheduleRules, schedules } from '../database/schema';

export const DEFAULT_TIME_ZONE = 'Europe/Berlin';
export const DEFAULT_SCHEDULE_NAME = 'Working hours';
export const DEFAULT_EVENT_TYPE = {
  slug: '30min',
  title: '30 Minute Meeting',
  durationMinutes: 30,
} as const;

/**
 * Creates the defaults every new user starts with (contract §3): schedule
 * "Working hours" Mon–Fri 09:00–17:00 in `timeZone` (default schedule) and
 * the event type `30min`.
 */
export function createUserDefaults(
  db: Db,
  userId: string,
  timeZone: string,
): void {
  const now = nowIso();
  const scheduleId = newId();
  db.transaction((tx) => {
    tx.insert(schedules)
      .values({
        id: scheduleId,
        userId,
        name: DEFAULT_SCHEDULE_NAME,
        timeZone,
        isDefault: true,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    tx.insert(scheduleRules)
      .values(
        [1, 2, 3, 4, 5].map((weekday) => ({
          id: newId(),
          scheduleId,
          weekday,
          startMinute: 9 * 60,
          endMinute: 17 * 60,
        })),
      )
      .run();
    tx.insert(eventTypes)
      .values({
        id: newId(),
        userId,
        slug: DEFAULT_EVENT_TYPE.slug,
        title: DEFAULT_EVENT_TYPE.title,
        durationMinutes: DEFAULT_EVENT_TYPE.durationMinutes,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  });
}
