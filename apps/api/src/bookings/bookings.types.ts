/** `Booking` shape of contract §7 (host view). */
export interface Booking {
  id: string;
  uid: string;
  title: string;
  startTime: string;
  endTime: string;
  status: 'accepted' | 'cancelled';
  attendee: {
    name: string;
    email: string;
    timeZone: string;
    locale: 'de' | 'en';
  };
  notes: string;
  eventType: { id: string; slug: string; title: string } | null;
  meetUrl: string | null;
  googleEventId: string | null;
  cancellationReason: string;
  cancelledBy: 'host' | 'attendee' | null;
  rescheduleCount: number;
  /** Cancelled while Google was not connected: the Google event may still exist. */
  googleSyncPending: boolean;
  manageUrl: string;
  createdAt: string;
  updatedAt: string;
}

/** `PublicBooking` shape of contract §7 (attendee view, no host email). */
export interface PublicBooking {
  uid: string;
  title: string;
  startTime: string;
  endTime: string;
  status: 'accepted' | 'cancelled';
  meetUrl: string | null;
  host: { name: string; username: string; timeZone: string };
  attendee: { name: string; email: string; timeZone: string };
  eventType: { slug: string; title: string; durationMinutes: number } | null;
  cancellationReason: string;
  canChange: boolean;
}

export interface BookingPage {
  items: Booking[];
  nextCursor: string | null;
}
