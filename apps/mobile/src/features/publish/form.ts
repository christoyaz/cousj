// The publish form's state (05 M16, with M18 on it since S0-100, and M19; B28): the driver's choices so far,
// held in memory by the publish screens (05 M16's `PublishDraftContext`). A reducer changes it: a new campus
// or direction clears the times (05 M16 Accept), the day and the point stay. The time rules are draft.ts's;
// this module turns the Beirut day and the "HH:MM" fields into its instants and says when M16 may go on.
import type { PriceChoice } from '@cousj/api-client';
import type { TripDirection } from '../../ui';
import { validateDraftTimes, type DraftTimeIssue, type PublishRules } from './draft';
import { addDays, beirutDate, beirutInstant, type LocalDate } from './when';

/** M19's stepper starts at 3 (05 M19). */
export const SEATS_DEFAULT = 3;
/** 07 §5.2 and 05: before 12:00 in Beirut a new trip goes to the campus, from noon it leaves it. */
const NOON = '12:00';

/** The driver's point: its label and its WGS84 degrees. */
export interface PublishPlace {
  label: string;
  lat: number;
  lng: number;
}

/**
 * The point to 5 decimals (about 1 m): the value trip-quote is asked for and publish_trip receives, which
 * check_publish_quote compares (it refuses a pin more than 1 m from the quote's).
 */
const round5 = (degrees: number): number => Math.round(degrees * 1e5) / 1e5;

export interface PublishForm {
  /** The `campuses.id` chosen; null until one is. */
  campusId: string | null;
  direction: TripDirection;
  /** The driver's point from M17 (B27), to 5 decimals; null until it is set. */
  place: PublishPlace | null;
  day: LocalDate;
  /** "HH:MM", Beirut. */
  leaveAt: string | null;
  /** The promise of a trip to the campus, "HH:MM", Beirut. */
  arriveBy: string | null;
  seats: number;
  /** B57: the car the trip is published with (M19 takes the driver's default car); null for none. */
  vehicleId?: string | null;
  /** B71: M19's cost share choice; null or left out, the server's suggestion. */
  price?: PriceChoice | null;
  /** M16's "Every week" switch (S0-101): the trip repeats on its day's weekday; holidays are skipped. */
  repeat: boolean;
}

export type PublishFormAction =
  | { type: 'campus'; campusId: string }
  | { type: 'direction'; direction: TripDirection }
  | { type: 'place'; place: PublishPlace }
  /** The member's home point (02 S0-124b): it never replaces a chosen point. */
  | { type: 'prefill'; place: PublishPlace }
  | { type: 'day'; day: LocalDate }
  | { type: 'leaveAt'; time: string }
  | { type: 'arriveBy'; time: string }
  | { type: 'seats'; seats: number }
  | { type: 'car'; vehicleId: string | null }
  | { type: 'repeat'; repeat: boolean }
  | { type: 'price'; price: PriceChoice | null }
  /** A whole new draft: M21's return trip (05 M21). */
  | { type: 'replace'; form: PublishForm };

export function initialPublishForm(now: Date, campusId: string | null): PublishForm {
  const today = beirutDate(now);
  return {
    campusId,
    direction: now < beirutInstant(today, NOON) ? 'to_campus' : 'from_campus',
    place: null,
    day: today,
    leaveAt: null,
    arriveBy: null,
    seats: SEATS_DEFAULT,
    repeat: false,
  };
}

/**
 * The points the app filled in by itself (the home point, 02 S0-124b). Not the member's choice, so a swap of
 * direction drops them: home never becomes the far end of a ride from campus.
 */
const filledIn = new WeakSet<PublishPlace>();

const withoutTimes = (form: PublishForm): PublishForm => ({
  ...form,
  leaveAt: null,
  arriveBy: null,
});

/** An amount of the driver's own was chosen under one trip's suggestion: another trip or car starts again from it. */
const withoutAmount = (form: PublishForm): PublishForm =>
  form.price?.mode === 'lowered' ? { ...form, price: null } : form;

const sameChoice = (a: PriceChoice | null, b: PriceChoice | null): boolean =>
  a?.mode === b?.mode &&
  (a?.mode !== 'lowered' || (b?.mode === 'lowered' && a.capMinor === b.capMinor));

export function publishFormReducer(form: PublishForm, action: PublishFormAction): PublishForm {
  switch (action.type) {
    case 'campus':
      return action.campusId === form.campusId
        ? form
        : withoutAmount(withoutTimes({ ...form, campusId: action.campusId }));
    case 'direction':
      return action.direction === form.direction
        ? form
        : withoutAmount(
            withoutTimes({
              ...form,
              direction: action.direction,
              place: form.place !== null && filledIn.has(form.place) ? null : form.place,
            }),
          );
    case 'place': {
      const place = {
        label: action.place.label,
        lat: round5(action.place.lat),
        lng: round5(action.place.lng),
      };
      const moved = form.place?.lat !== place.lat || form.place.lng !== place.lng;
      return moved ? withoutAmount({ ...form, place }) : { ...form, place };
    }
    case 'prefill': {
      if (form.place !== null) return form;
      const filled = publishFormReducer(form, { type: 'place', place: action.place });
      if (filled.place !== null) filledIn.add(filled.place);
      return filled;
    }
    case 'day':
      return { ...form, day: action.day };
    case 'leaveAt':
      return { ...form, leaveAt: action.time };
    case 'arriveBy':
      return { ...form, arriveBy: action.time };
    case 'seats':
      return { ...form, seats: action.seats };
    case 'car':
      // None and "not asked yet" are the same draft: a new one would lose the publish that is being retried.
      return (form.vehicleId ?? null) === action.vehicleId
        ? form
        : // A driver who had no car could only ride free: with one, the choice is open again.
          (form.vehicleId ?? null) === null
          ? { ...form, vehicleId: action.vehicleId, ...(form.price ? { price: null } : {}) }
          : withoutAmount({ ...form, vehicleId: action.vehicleId });
    case 'price':
      // No change keeps the same draft, as for the car: a new one would lose the publish that is being retried.
      return sameChoice(form.price ?? null, action.price) ? form : { ...form, price: action.price };
    case 'repeat':
      return { ...form, repeat: action.repeat };
    case 'replace':
      return action.form;
  }
}

/**
 * M21's Add the return trip (05 M21 Accept): from the same campus to the same point, on the same day with the
 * same seats and weekly choice, the time empty (never copied: the driver chooses it).
 */
export function returnTripForm(form: PublishForm): PublishForm {
  // The point has been used on a trip by now: it is the member's own, so a copy that is not marked as filled in.
  const place = form.place === null ? null : { ...form.place };
  // The way back has its own suggestion, so it starts from it.
  const back = withoutTimes({ ...form, direction: 'from_campus', place });
  return back.price ? { ...back, price: null } : back;
}

/**
 * The first date a weekly trip can have, as far as the phone knows: the server leaves out a date inside the
 * minimum lead (03 §3.2 SE-1), so the chosen day then starts a week later. A one-off keeps its day.
 */
export function repeatFirstDay(form: PublishForm, now: Date, rules: PublishRules): LocalDate {
  if (!form.repeat || form.leaveAt === null) return form.day;
  const earliest = now.getTime() + rules.minLeadMinutes * 60_000;
  return beirutInstant(form.day, form.leaveAt).getTime() < earliest
    ? addDays(form.day, 7)
    : form.day;
}

/** draft.ts's faults of the chosen times; none before the departure is chosen. */
export function routeStepIssues(
  form: PublishForm,
  now: Date,
  rules: PublishRules,
  usualDurationS?: number,
): DraftTimeIssue[] {
  if (form.leaveAt === null) return [];
  const toCampus = form.direction === 'to_campus';
  const issues = validateDraftTimes(
    {
      direction: form.direction,
      departureAt: beirutInstant(form.day, form.leaveAt),
      latestArrivalAt:
        toCampus && form.arriveBy !== null ? beirutInstant(form.day, form.arriveBy) : undefined,
      usualDurationS,
      weekly: form.repeat,
    },
    now,
    rules,
  );
  // The lead is a one-off's rule: a weekly trip only loses the dates inside it (repeatFirstDay).
  // A day that has passed (a draft left open over midnight) stays refused: the server takes no past start.
  return form.repeat && form.day >= beirutDate(now)
    ? issues.filter((issue) => !('rule' in issue && issue.rule === 'min_lead'))
    : issues;
}

/** M16's Next: a campus, a point, a departure and, to the campus, a promise, with no field in error. */
export function canLeaveRouteStep(form: PublishForm, issues: readonly DraftTimeIssue[]): boolean {
  return (
    form.campusId !== null &&
    form.place !== null &&
    form.leaveAt !== null &&
    (form.direction === 'from_campus' || form.arriveBy !== null) &&
    issues.length === 0
  );
}
