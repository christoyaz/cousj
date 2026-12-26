// The "Where to?" form's state (05 M22, S0-68, S0-90; B30): the passenger's choices so far, held in memory by
// the find screens. A new campus keeps the point (05 M22 Accept), the day and the time; a new direction
// clears the time, since "Arrive at {{campus}} by" becomes "Leave {{campus}} at". Search runs once the
// campus, the point, the day and the time are set. The days and instants are Beirut's (the publish feature's helpers).
import type { TripDirection } from '../../ui';
import { beirutDate, beirutInstant, type LocalDate } from '../publish';
import { searchableDay } from './search-window';

/** 05 M22 and 07 §5.2: before 12:00 in Beirut a search goes to the campus, from noon it leaves it. */
const NOON = '12:00';

export interface FindForm {
  /** The `campuses.id` chosen; null until one is (the campus step). */
  campusId: string | null;
  direction: TripDirection;
  /** The pickup or drop-off point M17 handed back (lib/pin-result.ts), its label and where it is; null until set. */
  place: FindPlace | null;
  day: LocalDate;
  /** "HH:MM", Beirut: the time to arrive by (to the campus) or to leave at (from it). */
  time: string | null;
  /** The "Every week" switch on the chosen day (05 M22, S0-90): the trip page offers the request with it on. */
  weekly: boolean;
}

/** A point and its label, as M17 confirms it. Personal data: kept in memory only, never logged. */
export interface FindPlace {
  label: string;
  lat: number;
  lng: number;
}

export type FindFormAction =
  | { type: 'campus'; campusId: string }
  | { type: 'direction'; direction: TripDirection }
  | { type: 'place'; place: FindPlace }
  /** The member's last used point (05 M22 Accept), offered once it is read: it never replaces a chosen point. */
  | { type: 'prefill'; place: FindPlace }
  | { type: 'day'; day: LocalDate }
  | { type: 'time'; time: string }
  | { type: 'weekly'; weekly: boolean };

/** The points the app filled in by itself (home, or the last used one): a swap of direction drops them. */
const filledIn = new WeakSet<FindPlace>();

/**
 * Today in Beirut (tomorrow once today has no time left to search for), and the campus and point the caller already has. The direction is the one the caller gives (the
 * route's link, or the one chosen earlier in the session: 05 M22), else the direction of the hour.
 */
export function initialFindForm(
  now: Date,
  campusId: string | null = null,
  place: FindPlace | null = null,
  direction?: TripDirection,
): FindForm {
  const today = beirutDate(now);
  return {
    campusId,
    direction: direction ?? (now < beirutInstant(today, NOON) ? 'to_campus' : 'from_campus'),
    place,
    day: searchableDay(now),
    time: null,
    weekly: false,
  };
}

export function findFormReducer(form: FindForm, action: FindFormAction): FindForm {
  switch (action.type) {
    case 'campus':
      return { ...form, campusId: action.campusId };
    case 'direction':
      return action.direction === form.direction
        ? form
        : {
            ...form,
            direction: action.direction,
            time: null,
            place: form.place !== null && filledIn.has(form.place) ? null : form.place,
          };
    case 'place':
      return { ...form, place: action.place };
    case 'prefill': {
      if (form.place !== null) return form;
      // A copy, so that marking it never marks the caller's own object.
      const place = { ...action.place };
      filledIn.add(place);
      return { ...form, place };
    }
    case 'day':
      return { ...form, day: action.day };
    case 'time':
      return { ...form, time: action.time };
    case 'weekly':
      return { ...form, weekly: action.weekly };
  }
}

/** M22's Search: a campus, a point and a time (the day always has one). */
export function canSearch(form: FindForm): boolean {
  return form.campusId !== null && form.place !== null && form.time !== null;
}
