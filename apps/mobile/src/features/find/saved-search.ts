// Between a search and a saved ride (05 M23, M69; review-log X7-2). "Alert me about new matches" keeps the searched
// campus, direction, point and weekday with a time window: the server matches the arrival (to a campus) or the
// departure (from one), so to a campus it is the half hour up to the asked time ("by 07:55"), from one half an hour
// either side. A saved ride's alert opens the search of its next day.
import type { Campus, SaveSearchInput, SavedSearch } from '@cousj/api-client';
import { beirutDate, beirutInstant, isoWeekday, publishDays } from '../publish';
import type { FindSearch } from './session';

const WINDOW_MIN = 30;
/** 03 DL-6: the local hours a search takes. */
const FIRST_MIN = 5 * 60;
const LAST_MIN = 22 * 60 + 59;
const DAY_END_MIN = 23 * 60 + 59;
/** A searched time is this far ahead at least, so it is not past by the time the server reads it. */
const LEAD_MS = 5 * 60 * 1000;

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
const within = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** What "Alert me about new matches" saves from the shown search. */
export function rideFromSearch({ query, place }: FindSearch): SaveSearchInput {
  const asked = minutes(query.localTime);
  const after = query.direction === 'to_campus' ? 0 : WINDOW_MIN;
  return {
    campusId: query.campusId,
    direction: query.direction,
    pin: query.pin,
    pointLabel: place.label,
    weekdays: 1 << (isoWeekday(query.localDate) - 1),
    windowStart: clock(within(asked - WINDOW_MIN, 0, DAY_END_MIN)),
    windowEnd: clock(within(asked + after, 0, DAY_END_MIN)),
  };
}

/** 03 §4.4: a search reaches seven days ahead. */
const HORIZON_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The search a saved ride opens with: the day of the trip that matched, when its alert says it, else its next day with enough of the window still ahead, at the time it was saved
 * by (the arrival to a campus, the middle from one), or five minutes from now once that has passed today.
 */
export function searchFromRide(
  ride: SavedSearch,
  campus: Campus,
  now: Date,
  matchedAt?: string,
): FindSearch | null {
  const middle = Math.floor((minutes(ride.windowStart) + minutes(ride.windowEnd)) / 2);
  const asked = ride.direction === 'to_campus' ? minutes(ride.windowEnd) : middle;
  const searched = within(asked, FIRST_MIN, LAST_MIN);
  const end = clock(within(minutes(ride.windowEnd), FIRST_MIN, LAST_MIN));
  const ahead = (day: string, time: string) =>
    beirutInstant(day, time).getTime() >= now.getTime() + LEAD_MS;
  const rideDay = (day: string) =>
    (ride.weekdays & (1 << (isoWeekday(day) - 1))) !== 0 && ahead(day, end);
  const matched = new Date(matchedAt ?? Number.NaN);
  const matchedDay = matched.getTime() > now.getTime() ? beirutDate(matched) : null;
  const localDate =
    matchedDay !== null && rideDay(matchedDay) ? matchedDay : publishDays(now, 8).find(rideDay);
  if (localDate === undefined) return null;
  // Only today can need a later minute, and the window's end is ahead, so this stops at or before it.
  let minute = searched;
  while (!ahead(localDate, clock(minute))) minute += 1;
  // A week ahead, the asked time can be a few minutes past what a search takes.
  while (
    beirutInstant(localDate, clock(minute)).getTime() > now.getTime() + HORIZON_MS &&
    ahead(localDate, clock(minute - 1))
  ) {
    minute -= 1;
  }
  const localTime = clock(minute);
  return {
    query: {
      direction: ride.direction,
      campusId: ride.campusId,
      pin: ride.pin,
      localDate,
      localTime,
    },
    campus: { shortName: campus.short_name, code: campus.code },
    place: { label: ride.pointLabel, lat: ride.pin.lat, lng: ride.pin.lng },
  };
}
