/** `EventType` shape of contract §7. */
export interface EventTypeDto {
  id: string;
  slug: string;
  title: string;
  description: string;
  durationMinutes: number;
  slotIntervalMinutes: number | null;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  minimumNoticeMinutes: number;
  bookingWindowDays: number;
  scheduleId: string | null;
  hidden: boolean;
  position: number;
  bookingUrl: string;
  createdAt: string;
  updatedAt: string;
}
