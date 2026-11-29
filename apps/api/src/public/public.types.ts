export interface PublicHost {
  name: string;
  username: string;
  timeZone: string;
  locale: 'de' | 'en';
  /** False while the host has no active Google connection. */
  available: boolean;
}

export interface PublicEventTypeSummary {
  slug: string;
  title: string;
  description: string;
  durationMinutes: number;
}

export interface PublicProfile {
  user: PublicHost;
  eventTypes: PublicEventTypeSummary[];
}

export interface PublicEventTypePage {
  user: PublicHost;
  eventType: PublicEventTypeSummary & { bookingWindowDays: number };
}
