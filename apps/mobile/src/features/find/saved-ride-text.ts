// The words of a saved ride (05 M69, the board): the direction, the campus and the time, then the place and the days.
// The server matches the latest arrival (to a campus) or the departure (from one), so a to-campus ride is said by
// the end of its window. The times are Beirut wall clock already.
import type { SavedSearch } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import type { TFunction } from 'i18next';
import { formatWeekdays } from '../../lib/time';

const ALL_DAYS = 127;

/** A bit per day (Monday = 1 … Sunday = 64) as the days' words: "Mondays", "Mon to Thu", "Mon · Wed · Fri". */
export function savedRideDays(weekdays: number, t: TFunction): string {
  if (weekdays === ALL_DAYS) return t(tk('find.saved.days.all'));
  const days = [1, 2, 3, 4, 5, 6, 7].filter((day) => (weekdays & (1 << (day - 1))) !== 0);
  const [first] = days;
  const last = days[days.length - 1];
  if (first === undefined || last === undefined) return '';
  if (days.length === 1) return t(tk('find.saved.days.one'), { day: formatWeekdays(days) });
  if (days.length > 2 && last - first === days.length - 1) {
    const [start, end] = [first, last].map(
      (day) => formatWeekdays([day, day + 1])?.split(' · ')[0],
    );
    return t(tk('find.saved.days.span'), { first: start, last: end });
  }
  return formatWeekdays(days) ?? '';
}

/** A row's two lines. */
export function savedRideLines(
  ride: SavedSearch,
  campus: string,
  t: TFunction,
): { title: string; spoken: string; detail: string } {
  const to = ride.direction === 'to_campus';
  const window = { campus, from: ride.windowStart, to: ride.windowEnd };
  const title = to
    ? t(tk('find.saved.toCampus'), { campus, time: ride.windowEnd })
    : t(tk('find.saved.fromCampus'), window);
  return {
    title,
    // 05 §4.3: a range is read "between 07:30 and 08:30".
    spoken: to ? title : t(tk('find.saved.fromCampus.a11y'), window),
    detail: t(to ? tk('find.saved.pickup') : tk('find.saved.dropoff'), {
      place: ride.pointLabel,
      days: savedRideDays(ride.weekdays, t),
    }),
  };
}
