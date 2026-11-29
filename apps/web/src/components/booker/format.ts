import type { BookerDictionary } from "@/i18n/de/booker";
import { splitDuration } from "./booker-utils";

/** "30 Min.", "1 Std.", "1 Std. 30 Min." */
export function formatDuration(t: BookerDictionary, totalMinutes: number): string {
  const { hours, minutes } = splitDuration(totalMinutes);
  if (hours === 0) return t.duration.minutes(minutes);
  if (minutes === 0) return t.duration.hours(hours);
  return t.duration.hoursMinutes(hours, minutes);
}
