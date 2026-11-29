import { ApiError } from '../common/api-error';
import { normalizeScheduleIntervals } from './schedule-intervals';

function details(fn: () => unknown): Record<string, string[]> {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return (error as ApiError).body.details as Record<string, string[]>;
  }
  throw new Error('expected a bad_request');
}

describe('normalizeScheduleIntervals', () => {
  it('converts to minutes and sorts', () => {
    const result = normalizeScheduleIntervals({
      rules: [
        { weekday: 2, start: '13:00', end: '24:00' },
        { weekday: 1, start: '09:00', end: '12:00' },
        { weekday: 2, start: '09:00', end: '13:00' },
      ],
      overrides: [
        { date: '2026-12-24', start: null, end: null },
        { date: '2026-12-23', start: '14:00', end: '16:00' },
        { date: '2026-12-23', start: '08:00', end: '10:00' },
      ],
    });
    expect(result.rules).toEqual([
      { weekday: 1, startMinute: 540, endMinute: 720 },
      { weekday: 2, startMinute: 540, endMinute: 780 },
      { weekday: 2, startMinute: 780, endMinute: 1440 },
    ]);
    expect(result.overrides).toEqual([
      { date: '2026-12-23', startMinute: 480, endMinute: 600 },
      { date: '2026-12-23', startMinute: 840, endMinute: 960 },
      { date: '2026-12-24', startMinute: null, endMinute: null },
    ]);
  });

  it('treats absent override times as an unavailable day', () => {
    expect(
      normalizeScheduleIntervals({
        rules: [],
        overrides: [{ date: '2026-12-24' }],
      }).overrides,
    ).toEqual([{ date: '2026-12-24', startMinute: null, endMinute: null }]);
  });

  it('rejects start >= end', () => {
    expect(
      details(() =>
        normalizeScheduleIntervals({
          rules: [{ weekday: 1, start: '12:00', end: '12:00' }],
          overrides: [{ date: '2026-12-24', start: '10:00', end: '09:00' }],
        }),
      ),
    ).toEqual({
      'rules.0.end': ['end must be after start'],
      'overrides.0.end': ['end must be after start'],
    });
  });

  it('rejects overlapping rules on the same weekday but allows touching ones', () => {
    expect(
      details(() =>
        normalizeScheduleIntervals({
          rules: [
            { weekday: 1, start: '09:00', end: '17:00' },
            { weekday: 1, start: '12:00', end: '13:00' },
            { weekday: 2, start: '12:00', end: '13:00' },
          ],
          overrides: [],
        }),
      ),
    ).toEqual({
      'rules.1': ['interval overlaps another interval on the same weekday'],
    });
    expect(() =>
      normalizeScheduleIntervals({
        rules: [
          { weekday: 1, start: '09:00', end: '12:00' },
          { weekday: 1, start: '12:00', end: '13:00' },
        ],
        overrides: [],
      }),
    ).not.toThrow();
  });

  it('rejects mixing unavailable and hours on one date, half-open rows and overlaps', () => {
    expect(
      details(() =>
        normalizeScheduleIntervals({
          rules: [],
          overrides: [
            { date: '2026-12-24', start: null, end: null },
            { date: '2026-12-24', start: '10:00', end: '11:00' },
            { date: '2026-12-25', start: '10:00', end: null },
            { date: '2026-12-26', start: '10:00', end: '12:00' },
            { date: '2026-12-26', start: '11:00', end: '13:00' },
          ],
        }),
      ),
    ).toEqual({
      'overrides.0': [
        'a date is either unavailable (one row) or has hours, not both',
      ],
      'overrides.1': [
        'a date is either unavailable (one row) or has hours, not both',
      ],
      'overrides.2': [
        'start and end must both be set, or both be null for an unavailable day',
      ],
      'overrides.4': ['interval overlaps another interval on the same date'],
    });
  });
});
