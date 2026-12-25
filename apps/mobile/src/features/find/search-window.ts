// The times "Where to?" may offer (05 M22): search_trips takes a time from now to the horizon whose Beirut time of
// day is inside the local window (03 §4.4, DL-6). The window is the publish form's own.
import { formatTime } from '../../lib/time';
import { addDays, beirutDate, beirutInstant, LOCAL_TIME_WINDOW, type LocalDate } from '../publish';

/** 05 M22: the date is today or one of the 7 days after it. */
export const FIND_HORIZON_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
/** With no time yet the picker starts a little ahead: the current minute is already past for today. */
const PICKER_LEAD_MS = 5 * 60 * 1000;

/** Today in Beirut while it still has a time to search for, else tomorrow. */
export function searchableDay(now: Date): LocalDate {
  const today = beirutDate(now);
  return beirutInstant(today, LOCAL_TIME_WINDOW.end) < now ? addDays(today, 1) : today;
}

/** Where the time picker opens on a day with no time chosen: a time the search takes, where the day has one. */
export function searchPickerStart(day: LocalDate, now: Date): Date {
  const { start, end } = LOCAL_TIME_WINDOW;
  let time = formatTime(new Date(now.getTime() + PICKER_LEAD_MS));
  if (time < start) time = start;
  else if (time > end) {
    time = day === beirutDate(now) && beirutInstant(day, end) >= now ? end : start;
  }
  const latest = new Date(now.getTime() + FIND_HORIZON_DAYS * DAY_MS);
  if (beirutInstant(day, time) > latest) {
    const last = formatTime(latest);
    time = last < start ? start : last;
  }
  return beirutInstant(day, time);
}
