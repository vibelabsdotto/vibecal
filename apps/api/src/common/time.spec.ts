import { formatTime, isValidDate, isValidTimeZone, parseTime } from './time';

describe('time helpers', () => {
  it('parses HH:MM including 24:00', () => {
    expect(parseTime('00:00')).toBe(0);
    expect(parseTime('09:30')).toBe(570);
    expect(parseTime('23:59')).toBe(1439);
    expect(parseTime('24:00')).toBe(1440);
    for (const bad of ['24:01', '9:00', '12:60', '', '12-00']) {
      expect(parseTime(bad)).toBeNull();
    }
  });

  it('formats minutes as HH:MM', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(570)).toBe('09:30');
    expect(formatTime(1440)).toBe('24:00');
    expect(() => formatTime(1441)).toThrow(RangeError);
  });

  it('validates dates and time zones', () => {
    expect(isValidDate('2026-02-28')).toBe(true);
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2026-2-1')).toBe(false);
    expect(isValidTimeZone('Europe/Berlin')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});
