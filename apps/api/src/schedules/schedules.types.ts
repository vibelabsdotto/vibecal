/** `Schedule` shape of contract §7. */
export interface ScheduleDto {
  id: string;
  name: string;
  timeZone: string;
  isDefault: boolean;
  rules: { weekday: number; start: string; end: string }[];
  overrides: { date: string; start: string | null; end: string | null }[];
  createdAt: string;
  updatedAt: string;
}

/**
 * The schedule an event type uses, in minutes, for the slot engine.
 * `rules` are sorted by weekday/start, `overrides` by date/start.
 */
export interface EffectiveSchedule {
  id: string;
  timeZone: string;
  rules: { weekday: number; startMinute: number; endMinute: number }[];
  overrides: {
    date: string;
    startMinute: number | null;
    endMinute: number | null;
  }[];
}
