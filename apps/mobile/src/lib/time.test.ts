// lib/time.ts (05 §4.3, 07 §8.4; B30): the clock texts of the app. Every time is written in Asia/Beirut
// whatever zone the device is in, a range with a thin space on each side of the en dash and kept on one
// line, and the pickup range is the later of the ETA and the promised pickup, ± 2 min.
import {
  calendarDaysBetween,
  formatDate,
  formatDayMonthYear,
  formatSpokenDate,
  formatTime,
  formatTimeRange,
  formatWeekday,
  formatWeekdays,
  pickupRange,
} from './time';

const THIN = '\u2009';
const JOINER = '\u2060';
const DASH = '\u2013';
const at = (iso: string) => new Date(iso);

describe('formatTime (05 §4.3: always Asia/Beirut, 24-hour, leading zero)', () => {
  it('writes a summer instant in Beirut time (UTC+3)', () => {
    expect(formatTime(at('2026-10-05T04:39:00Z'))).toBe('07:39');
  });

  it('writes a winter instant in Beirut time (UTC+2)', () => {
    expect(formatTime(at('2026-12-01T05:30:00Z'))).toBe('07:30');
  });

  it('writes the hours of the afternoon and of midnight on 24 hours', () => {
    expect(formatTime(at('2026-10-05T14:30:00Z'))).toBe('17:30');
    expect(formatTime(at('2026-10-05T21:05:00Z'))).toBe('00:05');
  });

  it('does not depend on the device zone', () => {
    // Jest gives the tests a copy of process.env, so TZ cannot move the zone here: the device zone is
    // played by an Intl.DateTimeFormat that falls back to it, as the real one does. time.ts builds its
    // formatter at import, so it is loaded afresh under each zone.
    const Real = Intl.DateTimeFormat;
    for (const zone of ['UTC', 'America/New_York', 'Asia/Tokyo']) {
      const device = jest
        .spyOn(Intl, 'DateTimeFormat')
        .mockImplementation((locale, options) => new Real(locale, { timeZone: zone, ...options }));
      try {
        jest.isolateModules(() => {
          const fresh = jest.requireActual<typeof import('./time')>('./time');
          expect(fresh.formatTime(at('2026-10-05T04:39:00Z'))).toBe('07:39');
        });
        expect(device).toHaveBeenCalledTimes(1);
      } finally {
        device.mockRestore();
      }
    }
  });
});

describe('formatTimeRange (07 §8.4, S0-63)', () => {
  const range = formatTimeRange(at('2026-10-05T04:39:00Z'), at('2026-10-05T04:43:00Z'));

  it('joins the two times with an en dash, a thin space on each side', () => {
    expect(range.replaceAll(JOINER, '')).toBe(`07:39${THIN}${DASH}${THIN}07:43`);
  });

  it('keeps the range on one line: a word joiner after each thin space', () => {
    expect(range).toBe(`07:39${THIN}${JOINER}${DASH}${THIN}${JOINER}07:43`);
  });

  it('is never the closed form, and never carries "≈"', () => {
    expect(range).not.toContain(`07:39${DASH}07:43`);
    expect(range).not.toContain('≈');
  });
});

describe('pickupRange (05 §4.3, 07 §5.5, 04 D4-17: the centre ± 2 min)', () => {
  const texts = (range: { from: Date; to: Date }) => [formatTime(range.from), formatTime(range.to)];

  it('centres on the ETA when it is later than the promised pickup', () => {
    const range = pickupRange(at('2026-10-05T04:41:00Z'), at('2026-10-05T04:38:00Z'));
    expect(texts(range)).toEqual(['07:39', '07:43']);
  });

  it('centres on the promised pickup when the ETA is earlier: never more than 2 min before it', () => {
    const range = pickupRange(at('2026-10-05T04:33:00Z'), at('2026-10-05T04:41:00Z'));
    expect(texts(range)).toEqual(['07:39', '07:43']);
  });

  it('centres on the quoted ETA for a prospect, who has no promised pickup yet', () => {
    expect(texts(pickupRange(at('2026-10-05T04:41:00Z')))).toEqual(['07:39', '07:43']);
  });

  it('rounds the centre to the whole minute, the half upwards', () => {
    expect(texts(pickupRange(at('2026-10-05T04:41:29Z')))).toEqual(['07:39', '07:43']);
    expect(texts(pickupRange(at('2026-10-05T04:40:30Z')))).toEqual(['07:39', '07:43']);
  });

  it('gives whole minutes, 4 minutes apart', () => {
    const range = pickupRange(at('2026-10-05T04:41:10.500Z'));
    expect(range.from.toISOString()).toBe('2026-10-05T04:39:00.000Z');
    expect(range.to.getTime() - range.from.getTime()).toBe(4 * 60_000);
  });
});

// B35: the chat's day separators and list times. 00:30 in Beirut on Mon 12 Oct is still Sun 11 Oct in UTC.
const MORNING = at('2026-10-12T04:30:00Z'); // Mon 12 Oct, 07:30 in Beirut
const JUST_AFTER_MIDNIGHT = at('2026-10-11T21:30:00Z'); // Mon 12 Oct, 00:30 in Beirut
const LATE_EVENING = at('2026-10-11T20:50:00Z'); // Sun 11 Oct, 23:50 in Beirut

describe('formatDayMonthYear (legal versions and consent records, issue 1418)', () => {
  it('writes day, month and year in Beirut, without the weekday', () => {
    expect(formatDayMonthYear(at('2026-12-03T10:00:00Z'))).toBe('3 Dec 2026');
    expect(formatDayMonthYear(at('2026-12-31T22:00:00Z'))).toBe('1 Jan 2027');
  });
});

describe('formatDate (05 §4.3: weekday, day and month, in Beirut)', () => {
  it('writes the Beirut calendar day', () => {
    expect(formatDate(MORNING)).toBe('Mon 12 Oct');
    expect(formatDate(JUST_AFTER_MIDNIGHT)).toBe('Mon 12 Oct');
    expect(formatDate(LATE_EVENING)).toBe('Sun 11 Oct');
  });

  // The review of B35: summer cases alone pass a fixed UTC+3. Lebanon in 2026: summer time from 00:00 on
  // Sun 29 Mar (22:00Z on the 28th) to 00:00 on Sun 25 Oct (21:00Z on the 24th), UTC+2 outside it.
  it('writes a winter night on its own day (UTC+2)', () => {
    expect(formatDate(at('2026-12-01T21:30:00Z'))).toBe('Tue 1 Dec');
  });

  it('writes the last half hour before summer time on its own day', () => {
    expect(formatDate(at('2026-03-28T21:30:00Z'))).toBe('Sat 28 Mar');
    expect(formatDate(at('2026-03-28T22:00:00Z'))).toBe('Sun 29 Mar');
  });
});

describe('calendarDaysBetween (Beirut calendar days, not 24-hour spans)', () => {
  it('counts 0 within one Beirut day, even across UTC midnight', () => {
    expect(calendarDaysBetween(JUST_AFTER_MIDNIGHT, MORNING)).toBe(0);
  });

  it('counts 1 for the Beirut day before, though less than 24 hours passed', () => {
    expect(calendarDaysBetween(LATE_EVENING, JUST_AFTER_MIDNIGHT)).toBe(1);
  });

  it('counts whole days across the end of summer time (Sun 25 Oct 2026)', () => {
    expect(calendarDaysBetween(MORNING, at('2026-10-26T05:30:00Z'))).toBe(14);
  });

  it('counts 1 across a winter midnight (UTC+2)', () => {
    expect(calendarDaysBetween(at('2026-12-01T21:30:00Z'), at('2026-12-01T22:30:00Z'))).toBe(1);
  });

  it('counts the hour repeated when summer time ends as the same day', () => {
    // 23:59, then 23:30 again after the clocks go back, then 00:00 on Sun 25 Oct.
    expect(calendarDaysBetween(at('2026-10-24T20:59:00Z'), at('2026-10-24T21:30:00Z'))).toBe(0);
    expect(calendarDaysBetween(at('2026-10-24T20:59:00Z'), at('2026-10-24T22:00:00Z'))).toBe(1);
  });
});

describe('formatDate and calendarDaysBetween do not depend on the device zone', () => {
  it('give the Beirut day under any device zone', () => {
    // The device zone is played as in formatTime's test above.
    const Real = Intl.DateTimeFormat;
    for (const zone of ['UTC', 'America/New_York', 'Asia/Tokyo']) {
      const device = jest
        .spyOn(Intl, 'DateTimeFormat')
        .mockImplementation((locale, options) => new Real(locale, { timeZone: zone, ...options }));
      try {
        jest.isolateModules(() => {
          const fresh = jest.requireActual<typeof import('./time')>('./time');
          expect(fresh.formatDate(JUST_AFTER_MIDNIGHT)).toBe('Mon 12 Oct');
          expect(fresh.calendarDaysBetween(LATE_EVENING, JUST_AFTER_MIDNIGHT)).toBe(1);
        });
      } finally {
        device.mockRestore();
      }
    }
  });
});

// B25, the inbox (M43): "Sun" in a row's time column and "Monday" in "Karim Haddad changed Monday's trip".
describe('formatWeekday (the Beirut weekday, short or long)', () => {
  it('names the Beirut day, not the UTC one', () => {
    expect(formatWeekday(JUST_AFTER_MIDNIGHT, 'short')).toBe('Mon');
    expect(formatWeekday(LATE_EVENING, 'short')).toBe('Sun');
    expect(formatWeekday(JUST_AFTER_MIDNIGHT, 'long')).toBe('Monday');
  });

  it('names a winter night by its own day (UTC+2)', () => {
    expect(formatWeekday(at('2026-12-01T21:30:00Z'), 'long')).toBe('Tuesday');
  });
});

describe('formatSpokenDate (a11y annotations: "Monday 12 October", in Beirut; B31)', () => {
  it('writes the weekday and the month in full, on the Beirut day', () => {
    expect(formatSpokenDate(MORNING)).toBe('Monday 12 October');
    expect(formatSpokenDate(JUST_AFTER_MIDNIGHT)).toBe('Monday 12 October');
    expect(formatSpokenDate(at('2026-12-01T21:30:00Z'))).toBe('Tuesday 1 December'); // 23:30, UTC+2
  });

  it('gives the Beirut day under any device zone', () => {
    const Real = Intl.DateTimeFormat;
    for (const zone of ['UTC', 'America/New_York']) {
      const device = jest
        .spyOn(Intl, 'DateTimeFormat')
        .mockImplementation((locale, options) => new Real(locale, { timeZone: zone, ...options }));
      try {
        jest.isolateModules(() => {
          const fresh = jest.requireActual<typeof import('./time')>('./time');
          expect(fresh.formatSpokenDate(JUST_AFTER_MIDNIGHT)).toBe('Monday 12 October');
        });
      } finally {
        device.mockRestore();
      }
    }
  });
});

describe("formatWeekdays (a series' weekdays on the person card, 05 M35)", () => {
  it('says one day in full and several short, in week order, once each', () => {
    expect(formatWeekdays([1])).toBe('Monday');
    expect(formatWeekdays([7])).toBe('Sunday');
    expect(formatWeekdays([5, 1, 3, 3])).toBe('Mon · Wed · Fri');
    expect(formatWeekdays([1, 2, 3, 4, 5, 6, 7])).toBe('Mon · Tue · Wed · Thu · Fri · Sat · Sun');
  });

  it('says nothing for a one-off trip', () => {
    expect(formatWeekdays(null)).toBeNull();
    expect(formatWeekdays([])).toBeNull();
  });
});

describe('formatDate on a phone that writes a comma (issue 1418, home-auth-18)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('joins the parts with spaces', () => {
    jest
      .spyOn(
        Intl.DateTimeFormat.prototype as unknown as { readonly format: unknown },
        'format',
        'get',
      )
      .mockReturnValue(() => 'Mon, 12 Oct');
    jest.isolateModules(() => {
      const fresh = jest.requireActual<typeof import('./time')>('./time');
      expect(fresh.formatDate(new Date('2026-10-12T07:12:00+03:00'))).toBe('Mon 12 Oct');
    });
  });
});
