// The clock texts of the app (05 §4.3, 07 §8.4; B30). Every time is written in Asia/Beirut, the clock of
// every campus, whatever zone the device is in, through Intl only. Each function takes its instants as
// arguments: nothing here reads the clock or the session zone. The spoken forms are i18n keys fed with
// formatTime's text ("between {{from}} and {{to}}", "about {{time}}", "arrives by {{time}}"): a screen
// reader reads "07:39" as a time.

// en-GB with the 23-hour cycle: "07:30", "00:05" (05 §4.3; never "24:05").
const BEIRUT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Beirut',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const MINUTE = 60_000;
/** Half the pickup range: the centre ± 2 min (07 §5.5, S0-58). */
const HALF_RANGE = 2 * MINUTE;
// A thin space, then a word joiner: the thin space alone allows a line break (UAX #14 class BA), so the
// joiner keeps the range on one line and no text needs numberOfLines, which would cut it at the largest
// text sizes (07 §8.4's open mechanism, settled in the decisions log, Sat 28 Nov 2026).
const THIN_NO_BREAK = '\u2009\u2060';
const EN_DASH = '\u2013';

/** A time in Beirut, 24-hour with a leading zero: "07:30". */
export function formatTime(at: Date): string {
  return BEIRUT.format(at);
}

/** A range of two times, "07:39 – 07:43": an en dash with a thin space on each side, on one line. */
export function formatTimeRange(from: Date, to: Date): string {
  return `${formatTime(from)}${THIN_NO_BREAK}${EN_DASH}${THIN_NO_BREAK}${formatTime(to)}`;
}

/**
 * The passenger's estimated pickup (05 §4.3, 04 D4-17): the centre is the later of the pickup ETA and
 * the promised pickup, rounded to the whole minute, and the range is the centre ± 2 min. A prospect has
 * no promised pickup yet, so the centre is the quoted ETA.
 */
export function pickupRange(etaAt: Date, promisedAt?: Date): { from: Date; to: Date } {
  const latest = Math.max(etaAt.getTime(), promisedAt?.getTime() ?? etaAt.getTime());
  const centre = Math.round(latest / MINUTE) * MINUTE;
  return { from: new Date(centre - HALF_RANGE), to: new Date(centre + HALF_RANGE) };
}

// B35, the chat: the date line and the calendar-day gap. Their formatters are built on first use, so the
// module still builds one formatter at import (formatTime's test counts it).
let dateFormat: Intl.DateTimeFormat | undefined;
let recordFormat: Intl.DateTimeFormat | undefined;
let dayFormat: Intl.DateTimeFormat | undefined;
const DAY = 24 * 60 * MINUTE;

/** A date of record in Beirut, with its year: "3 Dec 2026" (legal versions and consents, issue 1418). */
export function formatDayMonthYear(at: Date): string {
  recordFormat ??= new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Beirut',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const parts = recordFormat.formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((piece) => piece.type === type)?.value ?? '';
  return `${part('day')} ${part('month')} ${part('year')}`;
}

/** A date in Beirut, weekday, day and month: "Mon 5 Oct" (05 §4.3). */
export function formatDate(at: Date): string {
  dateFormat ??= new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Beirut',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  // From the parts: a phone's own format puts a comma after the weekday.
  const parts = dateFormat.formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((piece) => piece.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')}`;
}

// B31: the day as a screen reader says it, built on first use too.
let spokenFormat: Intl.DateTimeFormat | undefined;

/** A date in Beirut as it is read aloud: "Monday 12 October" (the a11y annotations, M26 and M27). */
export function formatSpokenDate(at: Date): string {
  spokenFormat ??= new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Beirut',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const parts = spokenFormat.formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((piece) => piece.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')}`;
}

/** The Beirut calendar day of an instant, as whole days since 1 Jan 1970. */
function beirutDay(at: Date): number {
  dayFormat ??= new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Beirut',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  });
  const parts = dayFormat.formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((piece) => piece.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day')) / DAY;
}

/**
 * How many Beirut calendar days `from` is before `to`: 0 on the same day, 1 on the day before, whatever
 * the hours between ("Yesterday" at 00:30 for a message of 23:50).
 */
export function calendarDaysBetween(from: Date, to: Date): number {
  return beirutDay(to) - beirutDay(from);
}

// B25, the inbox (M43): its time column ("Sun") and "Karim Haddad changed Monday's trip". Built on first
// use, as B35's formatters are.
const weekdayFormats: Partial<Record<'short' | 'long', Intl.DateTimeFormat>> = {};

/** The Beirut weekday of an instant: "Mon" (short) or "Monday" (long). */
export function formatWeekday(at: Date, width: 'short' | 'long'): string {
  weekdayFormats[width] ??= new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Beirut',
    weekday: width,
  });
  return weekdayFormats[width].format(at);
}

/**
 * A series' weekdays (ISO 1 = Monday … 7 = Sunday, as the server sends them) as the person card says them: one day in
 * full ("Monday"), several short and in week order ("Mon · Wed · Fri", 05 M35). Null for none, so a one-off trip draws
 * no line.
 */
export function formatWeekdays(days: readonly number[] | null): string | null {
  if (days === null || days.length === 0) return null;
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  // 2026-12-21 is a Monday: noon UTC is the same Beirut day.
  const name = (day: number, width: 'short' | 'long') =>
    formatWeekday(new Date(Date.UTC(2026, 11, 20 + day, 12)), width);
  const [only] = sorted;
  return sorted.length === 1 && only !== undefined
    ? name(only, 'long')
    : sorted.map((day) => name(day, 'short')).join(' · ');
}
