import {
  computeSlots,
  displayRange,
  mergeIntervals,
  SlotRangeError,
  subtractInterval,
  zonedTime,
  type ComputeSlotsInput,
  type ScheduleInput,
  type SlotEventType,
} from './slots';

const BERLIN = 'Europe/Berlin';
const at = (iso: string): number => Date.parse(iso);

const weekdays = (start: number, end: number) =>
  [1, 2, 3, 4, 5].map((weekday) => ({
    weekday,
    startMinute: start,
    endMinute: end,
  }));

const workingHours: ScheduleInput = {
  timeZone: BERLIN,
  rules: weekdays(9 * 60, 17 * 60),
  overrides: [],
};

const thirty: SlotEventType = {
  durationMinutes: 30,
  slotIntervalMinutes: null,
  bufferBeforeMinutes: 0,
  bufferAfterMinutes: 0,
  minimumNoticeMinutes: 0,
  bookingWindowDays: 365,
};

function slots(overrides: Partial<ComputeSlotsInput> = {}) {
  return computeSlots({
    schedule: workingHours,
    eventType: thirty,
    busy: [],
    from: '2026-03-02',
    to: '2026-03-02',
    timeZone: BERLIN,
    now: at('2026-01-01T00:00:00Z'),
    ...overrides,
  });
}

/** Every half hour (or `stepMinutes`) from `first` to `last`, inclusive, as ISO strings. */
function series(first: string, last: string, stepMinutes = 30): string[] {
  const out: string[] = [];
  for (let t = at(first); t <= at(last); t += stepMinutes * 60_000) {
    out.push(new Date(t).toISOString());
  }
  return out;
}

describe('slot engine', () => {
  describe('working intervals', () => {
    it('steps through Mon–Fri 09:00–17:00 Berlin (CET = UTC+1)', () => {
      const result = slots();
      expect(result.timeZone).toBe(BERLIN);
      expect(result.slots).toEqual({
        '2026-03-02': series('2026-03-02T08:00:00Z', '2026-03-02T15:30:00Z'),
      });
    });

    it('omits days without slots (weekend)', () => {
      const result = slots({ from: '2026-03-06', to: '2026-03-09' });
      expect(Object.keys(result.slots)).toEqual(['2026-03-06', '2026-03-09']);
    });

    it('returns slots in ascending order across days', () => {
      const result = slots({ from: '2026-03-02', to: '2026-03-06' });
      const all = Object.values(result.slots).flat();
      expect(all).toHaveLength(5 * 16);
      expect([...all].sort()).toEqual(all);
    });

    it('steps from each working interval start', () => {
      const result = slots({
        schedule: {
          timeZone: BERLIN,
          rules: [
            { weekday: 1, startMinute: 9 * 60, endMinute: 12 * 60 },
            { weekday: 1, startMinute: 13 * 60 + 15, endMinute: 17 * 60 },
          ],
          overrides: [],
        },
        eventType: { ...thirty, durationMinutes: 60 },
      });
      expect(result.slots['2026-03-02']).toEqual([
        '2026-03-02T08:00:00.000Z',
        '2026-03-02T09:00:00.000Z',
        '2026-03-02T10:00:00.000Z',
        '2026-03-02T12:15:00.000Z',
        '2026-03-02T13:15:00.000Z',
        '2026-03-02T14:15:00.000Z',
      ]);
    });

    it('merges touching intervals across midnight so a slot can span it', () => {
      const result = slots({
        schedule: {
          timeZone: BERLIN,
          rules: [
            { weekday: 1, startMinute: 22 * 60, endMinute: 1440 },
            { weekday: 2, startMinute: 0, endMinute: 2 * 60 },
          ],
          overrides: [],
        },
        eventType: {
          ...thirty,
          durationMinutes: 120,
          slotIntervalMinutes: 60,
        },
        from: '2026-03-02',
        to: '2026-03-03',
      });
      expect(result.slots).toEqual({
        '2026-03-02': ['2026-03-02T21:00:00.000Z', '2026-03-02T22:00:00.000Z'],
        '2026-03-03': ['2026-03-02T23:00:00.000Z'],
      });
    });

    it('supports "24:00" ends', () => {
      const result = slots({
        schedule: {
          timeZone: BERLIN,
          rules: [{ weekday: 1, startMinute: 23 * 60, endMinute: 1440 }],
          overrides: [],
        },
      });
      expect(result.slots).toEqual({
        '2026-03-02': ['2026-03-02T22:00:00.000Z', '2026-03-02T22:30:00.000Z'],
      });
    });
  });

  describe('slot grid is independent of the requested range', () => {
    const always: ScheduleInput = {
      timeZone: BERLIN,
      rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        startMinute: 0,
        endMinute: 1440,
      })),
      overrides: [],
    };
    const lateShift: ScheduleInput = {
      timeZone: BERLIN,
      rules: [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => [
        { weekday, startMinute: 0, endMinute: 2 * 60 },
        { weekday, startMinute: 20 * 60 + 5, endMinute: 1440 },
      ]),
      overrides: [{ date: '2026-03-28', startMinute: 7 * 60, endMinute: 1440 }],
    };
    const cases: { name: string; schedule: ScheduleInput; days: string[] }[] =
      [
        {
          name: '24/7',
          schedule: always,
          days: ['2026-12-10', '2026-03-29', '2026-10-25'],
        },
        {
          name: 'evening + early morning with an override',
          schedule: lateShift,
          days: ['2026-03-28', '2026-03-29', '2026-10-25'],
        },
      ];
    const durations = [25, 50, 90];

    for (const { name, schedule, days } of cases) {
      for (const duration of durations) {
        it(`${name}, ${duration} min: day D looks the same whatever from is`, () => {
          for (const day of days) {
            const single = slots({
              schedule,
              eventType: { ...thirty, durationMinutes: duration },
              from: day,
              to: day,
            }).slots[day];
            expect(single?.length).toBeGreaterThan(0);
            for (const back of [1, 2, 9, 20, 41]) {
              const from = new Date(Date.parse(day) - back * 86_400_000)
                .toISOString()
                .slice(0, 10);
              const wide = slots({
                schedule,
                eventType: { ...thirty, durationMinutes: duration },
                from,
                to: day,
              }).slots[day];
              expect(wide).toEqual(single);
            }
          }
        });
      }
    }

    it('starts every day of a 24/7 schedule at local midnight (50 min)', () => {
      const result = slots({
        schedule: always,
        eventType: { ...thirty, durationMinutes: 50 },
        from: '2026-12-01',
        to: '2026-12-31',
      });
      expect(result.slots['2026-12-10']?.slice(0, 3)).toEqual([
        '2026-12-09T23:00:00.000Z',
        '2026-12-09T23:50:00.000Z',
        '2026-12-10T00:40:00.000Z',
      ]);
    });
  });

  describe('DST in Europe/Berlin', () => {
    const allDaySunday: ScheduleInput = {
      timeZone: BERLIN,
      rules: [{ weekday: 0, startMinute: 0, endMinute: 1440 }],
      overrides: [],
    };
    const hourly: SlotEventType = { ...thirty, durationMinutes: 60 };

    it('2026-03-29 (spring forward) has 23 hourly slots', () => {
      const result = slots({
        schedule: allDaySunday,
        eventType: hourly,
        from: '2026-03-29',
        to: '2026-03-29',
      });
      expect(result.slots['2026-03-29']).toEqual(
        series('2026-03-28T23:00:00Z', '2026-03-29T21:00:00Z', 60),
      );
      expect(result.slots['2026-03-29']).toHaveLength(23);
    });

    it('2026-10-25 (fall back) has 25 hourly slots', () => {
      const result = slots({
        schedule: allDaySunday,
        eventType: hourly,
        from: '2026-10-25',
        to: '2026-10-25',
      });
      expect(result.slots['2026-10-25']).toEqual(
        series('2026-10-24T22:00:00Z', '2026-10-25T22:00:00Z', 60),
      );
      expect(result.slots['2026-10-25']).toHaveLength(25);
    });

    it('keeps 09:00 local before and after each switch', () => {
      const nineToTen: ScheduleInput = {
        timeZone: BERLIN,
        rules: [{ weekday: 0, startMinute: 9 * 60, endMinute: 10 * 60 }],
        overrides: [],
      };
      const spring = slots({
        schedule: nineToTen,
        eventType: hourly,
        from: '2026-03-22',
        to: '2026-03-29',
      });
      expect(spring.slots).toEqual({
        '2026-03-22': ['2026-03-22T08:00:00.000Z'],
        '2026-03-29': ['2026-03-29T07:00:00.000Z'],
      });
      const autumn = slots({
        schedule: nineToTen,
        eventType: hourly,
        from: '2026-10-18',
        to: '2026-10-25',
      });
      expect(autumn.slots).toEqual({
        '2026-10-18': ['2026-10-18T07:00:00.000Z'],
        '2026-10-25': ['2026-10-25T08:00:00.000Z'],
      });
    });

    it('moves a rule starting in the spring gap to 03:00 CEST', () => {
      const result = slots({
        schedule: {
          timeZone: BERLIN,
          rules: [{ weekday: 0, startMinute: 2 * 60, endMinute: 4 * 60 }],
          overrides: [],
        },
        from: '2026-03-29',
        to: '2026-03-29',
      });
      expect(result.slots['2026-03-29']).toEqual([
        '2026-03-29T01:00:00.000Z',
        '2026-03-29T01:30:00.000Z',
      ]);
    });

    it('converts wall-clock minutes with zonedTime', () => {
      expect(
        new Date(zonedTime('2026-03-29', 1440, BERLIN)).toISOString(),
      ).toBe('2026-03-29T22:00:00.000Z');
      expect(
        new Date(zonedTime('2026-10-25', 1440, BERLIN)).toISOString(),
      ).toBe('2026-10-25T23:00:00.000Z');
    });
  });

  describe('date overrides', () => {
    it('an unavailable override removes the whole day', () => {
      const result = slots({
        schedule: {
          ...workingHours,
          overrides: [
            { date: '2026-03-02', startMinute: null, endMinute: null },
          ],
        },
        from: '2026-03-02',
        to: '2026-03-03',
      });
      expect(Object.keys(result.slots)).toEqual(['2026-03-03']);
    });

    it('custom hours replace the weekday rules of that date', () => {
      const result = slots({
        schedule: {
          ...workingHours,
          overrides: [
            { date: '2026-03-02', startMinute: 10 * 60, endMinute: 11 * 60 },
            {
              date: '2026-03-02',
              startMinute: 15 * 60,
              endMinute: 15 * 60 + 30,
            },
          ],
        },
      });
      expect(result.slots['2026-03-02']).toEqual([
        '2026-03-02T09:00:00.000Z',
        '2026-03-02T09:30:00.000Z',
        '2026-03-02T14:00:00.000Z',
      ]);
    });

    it('an override adds availability on a day without rules', () => {
      const result = slots({
        schedule: {
          ...workingHours,
          overrides: [
            { date: '2026-03-07', startMinute: 12 * 60, endMinute: 13 * 60 },
          ],
        },
        from: '2026-03-07',
        to: '2026-03-08',
      });
      expect(result.slots).toEqual({
        '2026-03-07': ['2026-03-07T11:00:00.000Z', '2026-03-07T11:30:00.000Z'],
      });
    });
  });

  describe('busy time and buffers', () => {
    const meeting = {
      start: at('2026-03-02T09:00:00Z'),
      end: at('2026-03-02T09:30:00Z'),
    };

    it('drops overlapping slots and keeps touching ones', () => {
      const result = slots({ busy: [meeting] });
      const day = result.slots['2026-03-02'];
      expect(day).not.toContain('2026-03-02T09:00:00.000Z');
      expect(day).toContain('2026-03-02T08:30:00.000Z');
      expect(day).toContain('2026-03-02T09:30:00.000Z');
      expect(day).toHaveLength(15);
    });

    it('widens each slot by its buffers before checking busy time', () => {
      const result = slots({
        busy: [meeting],
        eventType: {
          ...thirty,
          bufferBeforeMinutes: 15,
          bufferAfterMinutes: 15,
        },
      });
      const day = result.slots['2026-03-02'];
      expect(day).toContain('2026-03-02T08:00:00.000Z');
      expect(day).not.toContain('2026-03-02T08:30:00.000Z');
      expect(day).not.toContain('2026-03-02T09:00:00.000Z');
      expect(day).not.toContain('2026-03-02T09:30:00.000Z');
      expect(day).toContain('2026-03-02T10:00:00.000Z');
      expect(day).toHaveLength(13);
    });

    it('a buffer after only blocks the slot before a meeting', () => {
      const result = slots({
        busy: [meeting],
        eventType: { ...thirty, bufferAfterMinutes: 10 },
      });
      const day = result.slots['2026-03-02'];
      expect(day).not.toContain('2026-03-02T08:30:00.000Z');
      expect(day).toContain('2026-03-02T09:30:00.000Z');
    });

    it('a busy block longer than the working day removes the day', () => {
      const result = slots({
        busy: [
          {
            start: at('2026-03-01T00:00:00Z'),
            end: at('2026-03-03T00:00:00Z'),
          },
        ],
      });
      expect(result.slots).toEqual({});
    });
  });

  describe('minimum notice and booking window', () => {
    it('drops slots before now + minimum notice (equal is allowed)', () => {
      const result = slots({
        now: at('2026-03-02T09:00:00Z'),
        eventType: { ...thirty, minimumNoticeMinutes: 120 },
      });
      expect(result.slots['2026-03-02'][0]).toBe('2026-03-02T11:00:00.000Z');
      const later = slots({
        now: at('2026-03-02T09:10:00Z'),
        eventType: { ...thirty, minimumNoticeMinutes: 120 },
      });
      expect(later.slots['2026-03-02'][0]).toBe('2026-03-02T11:30:00.000Z');
    });

    it('drops past slots even with zero notice', () => {
      const result = slots({ now: at('2026-03-10T00:00:00Z') });
      expect(result.slots).toEqual({});
    });

    it('drops slots after now + booking window (equal is allowed)', () => {
      const result = slots({
        now: at('2026-03-02T08:00:00Z'),
        eventType: { ...thirty, bookingWindowDays: 1 },
        from: '2026-03-02',
        to: '2026-03-04',
      });
      expect(result.slots['2026-03-03']).toEqual(['2026-03-03T08:00:00.000Z']);
      expect(result.slots['2026-03-04']).toBeUndefined();
    });
  });

  describe('display time zone', () => {
    it('groups by the America/New_York date', () => {
      const result = slots({ timeZone: 'America/New_York' });
      expect(result.timeZone).toBe('America/New_York');
      expect(result.slots).toEqual({
        '2026-03-02': series('2026-03-02T08:00:00Z', '2026-03-02T15:30:00Z'),
      });
    });

    it('clips to the America/New_York day boundaries', () => {
      const result = slots({
        schedule: {
          timeZone: BERLIN,
          rules: [{ weekday: 1, startMinute: 0, endMinute: 8 * 60 }],
          overrides: [],
        },
        timeZone: 'America/New_York',
        from: '2026-03-01',
        to: '2026-03-02',
      });
      expect(result.slots['2026-03-02']).toEqual(
        series('2026-03-02T05:00:00Z', '2026-03-02T06:30:00Z'),
      );
      expect(result.slots['2026-03-01']).toEqual(
        series('2026-03-01T23:00:00Z', '2026-03-02T04:30:00Z'),
      );
      expect(Object.keys(result.slots)).toEqual(['2026-03-01', '2026-03-02']);
    });

    it('splits a Berlin working day over two Asia/Tokyo dates', () => {
      const single = slots({ timeZone: 'Asia/Tokyo' });
      expect(single.slots).toEqual({
        '2026-03-02': series('2026-03-02T08:00:00Z', '2026-03-02T14:30:00Z'),
      });
      const both = slots({
        timeZone: 'Asia/Tokyo',
        from: '2026-03-02',
        to: '2026-03-03',
      });
      expect(both.slots['2026-03-03']).toEqual([
        '2026-03-02T15:00:00.000Z',
        '2026-03-02T15:30:00.000Z',
        ...series('2026-03-03T08:00:00Z', '2026-03-03T14:30:00Z'),
      ]);
    });

    it('uses a schedule in another time zone than the display', () => {
      const result = slots({
        schedule: { ...workingHours, timeZone: 'America/New_York' },
        timeZone: BERLIN,
        from: '2026-03-02',
        to: '2026-03-02',
      });
      expect(result.slots['2026-03-02']).toEqual(
        series('2026-03-02T14:00:00Z', '2026-03-02T21:30:00Z'),
      );
    });
  });

  describe('slot interval', () => {
    it('60-minute meetings every 30 minutes', () => {
      const result = slots({
        eventType: { ...thirty, durationMinutes: 60, slotIntervalMinutes: 30 },
      });
      expect(result.slots['2026-03-02']).toEqual(
        series('2026-03-02T08:00:00Z', '2026-03-02T15:00:00Z'),
      );
    });

    it('30-minute meetings every 45 minutes', () => {
      const result = slots({
        eventType: { ...thirty, slotIntervalMinutes: 45 },
      });
      expect(result.slots['2026-03-02']).toEqual(
        series('2026-03-02T08:00:00Z', '2026-03-02T15:30:00Z', 45),
      );
      expect(result.slots['2026-03-02']).toHaveLength(11);
    });
  });

  describe('range', () => {
    it('accepts up to 42 days and rejects more', () => {
      expect(() =>
        displayRange('2026-03-01', '2026-04-11', BERLIN),
      ).not.toThrow();
      expect(() => displayRange('2026-03-01', '2026-04-12', BERLIN)).toThrow(
        SlotRangeError,
      );
    });

    it('rejects reversed and invalid dates', () => {
      expect(() => displayRange('2026-03-02', '2026-03-01', BERLIN)).toThrow(
        SlotRangeError,
      );
      expect(() => displayRange('2026-02-30', '2026-03-01', BERLIN)).toThrow(
        SlotRangeError,
      );
    });

    it('spans the local day of the display time zone', () => {
      const range = displayRange('2026-03-29', '2026-03-29', BERLIN);
      expect(new Date(range.start).toISOString()).toBe(
        '2026-03-28T23:00:00.000Z',
      );
      expect(new Date(range.end).toISOString()).toBe(
        '2026-03-29T22:00:00.000Z',
      );
    });
  });

  describe('interval helpers', () => {
    it('merges overlapping and touching intervals', () => {
      expect(
        mergeIntervals([
          { start: 5, end: 7 },
          { start: 1, end: 3 },
          { start: 3, end: 4 },
          { start: 6, end: 9 },
          { start: 2, end: 2 },
        ]),
      ).toEqual([
        { start: 1, end: 4 },
        { start: 5, end: 9 },
      ]);
    });

    it('subtracts an interval', () => {
      expect(
        subtractInterval(
          [
            { start: 0, end: 10 },
            { start: 20, end: 30 },
          ],
          { start: 5, end: 25 },
        ),
      ).toEqual([
        { start: 0, end: 5 },
        { start: 25, end: 30 },
      ]);
    });
  });
});
