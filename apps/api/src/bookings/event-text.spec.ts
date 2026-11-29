import { eventAttendeeName, eventDescription } from './event-text';

describe('eventAttendeeName', () => {
  it('keeps ordinary names', () => {
    expect(eventAttendeeName('Ada Lovelace')).toBe('Ada Lovelace');
    expect(eventAttendeeName('Dr. Jürgen Müller-Lüdenscheidt')).toBe(
      'Dr. Jürgen Müller-Lüdenscheidt',
    );
    expect(eventAttendeeName("J.R.R. O'Brien")).toBe("J.R.R. O'Brien");
  });

  it('removes line breaks and control characters', () => {
    expect(eventAttendeeName('Ada\nClick below\r\n\tnow‮')).toBe(
      'Ada Click below now',
    );
  });

  it('removes URLs, domains and e-mail addresses', () => {
    expect(eventAttendeeName('Win https://evil.example/x?y=1 now')).toBe(
      'Win now',
    );
    expect(eventAttendeeName('Visit www.evil.example today')).toBe(
      'Visit today',
    );
    expect(eventAttendeeName('Prize at evil.example/claim')).toBe('Prize at');
    expect(eventAttendeeName('mail me: scam@evil.example')).toBe('mail me:');
    expect(eventAttendeeName('hxxp evil.co.uk')).toBe('hxxp');
  });

  it('falls back to Guest when nothing is left', () => {
    expect(eventAttendeeName('https://evil.example')).toBe('Guest');
    expect(eventAttendeeName(' \n ')).toBe('Guest');
  });
});

describe('eventDescription', () => {
  it('is a fixed sentence plus the manage link', () => {
    expect(eventDescription('https://cal.example.com/booking/uid')).toBe(
      'Booked with VibeCal.\n\nManage booking: https://cal.example.com/booking/uid',
    );
  });
});
