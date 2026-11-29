/** `GoogleStatus` shape of contract §7. */
export interface GoogleStatus {
  connected: boolean;
  status: 'active' | 'invalid' | null;
  email: string | null;
  targetCalendarId: string | null;
  calendars: {
    id: string;
    summary: string;
    primary: boolean;
    accessRole: string;
    checkConflicts: boolean;
  }[];
}

/** Where a booking's Google event lives. */
export interface GoogleEventRef {
  calendarId: string;
  eventId: string;
}

export interface CreatedEvent extends GoogleEventRef {
  meetUrl: string | null;
}
