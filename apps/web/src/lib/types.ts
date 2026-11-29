/** API shapes of contract §7 (camelCase JSON). */

export type Locale = "de" | "en";

export type Role = "admin" | "user";

export type User = {
  id: string;
  name: string;
  email: string;
  username: string;
  role: Role;
  timeZone: string;
  locale: Locale;
  timeFormat: 12 | 24;
  weekStart: 0 | 1;
  googleConnected: boolean;
};

export type EventType = {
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
};

export type ScheduleRule = { weekday: number; start: string; end: string };
export type ScheduleOverride = { date: string; start: string | null; end: string | null };

export type Schedule = {
  id: string;
  name: string;
  timeZone: string;
  isDefault: boolean;
  rules: ScheduleRule[];
  overrides: ScheduleOverride[];
  createdAt: string;
  updatedAt: string;
};

export type BookingStatus = "accepted" | "cancelled";

export type Booking = {
  id: string;
  uid: string;
  title: string;
  startTime: string;
  endTime: string;
  status: BookingStatus;
  attendee: { name: string; email: string; timeZone: string; locale: Locale };
  notes: string;
  eventType: { id: string; slug: string; title: string } | null;
  meetUrl: string | null;
  googleEventId: string | null;
  cancellationReason: string;
  cancelledBy: "host" | "attendee" | null;
  rescheduleCount: number;
  /** Cancelled while Google was not connected: the Google event may still exist. */
  googleSyncPending: boolean;
  manageUrl: string;
  createdAt: string;
  updatedAt: string;
};

export type SlotsResult = { timeZone: string; slots: Record<string, string[]> };

export type GoogleStatus = {
  connected: boolean;
  status: "active" | "invalid" | null;
  email: string | null;
  targetCalendarId: string | null;
  calendars: { id: string; summary: string; primary: boolean; accessRole: string; checkConflicts: boolean }[];
};

export type SignInMethods = {
  password: boolean;
  google: { available: boolean; linked: boolean; email: string | null };
};

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  username: string;
  role: Role;
  createdAt: string;
  hasPassword: boolean;
  googleSignInLinked: boolean;
  calendarConnected: boolean;
  upcomingBookings: number;
};

export type InstanceSettings = { signupOpen: boolean };

/** `GET /v1/public/instance`: what the sign-in and sign-up pages offer. */
export type PublicInstance = { googleSignIn: boolean; signupOpen: boolean };

export type ApiToken = {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export type PublicHost = {
  name: string;
  username: string;
  timeZone: string;
  locale: Locale;
  available: boolean;
};

export type PublicEventTypeSummary = {
  slug: string;
  title: string;
  description: string;
  durationMinutes: number;
};

export type PublicProfile = { user: PublicHost; eventTypes: PublicEventTypeSummary[] };

export type PublicEventTypePage = {
  user: PublicHost;
  eventType: PublicEventTypeSummary & { bookingWindowDays: number };
};

export type PublicBooking = {
  uid: string;
  title: string;
  startTime: string;
  endTime: string;
  status: BookingStatus;
  meetUrl: string | null;
  host: { name: string; username: string; timeZone: string };
  attendee: { name: string; email: string; timeZone: string };
  eventType: { slug: string; title: string; durationMinutes: number } | null;
  cancellationReason: string;
  canChange: boolean;
};

export type ApiErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "slot_unavailable"
  | "calendar_not_connected"
  | "calendar_unavailable"
  | "rate_limited"
  | "booking_limit"
  | "captcha_failed"
  | "payload_too_large"
  | "internal_error"
  | "network_error";

export type Paginated<T> = { items: T[]; nextCursor: string | null };
export type ItemList<T> = { items: T[] };
