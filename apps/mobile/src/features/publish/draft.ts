// The publish draft's time rules (05 M18 "Validation", on M16 since S0-100; 03 §4.2 step 6, DL-6, DL-16),
// checked on the phone before the server checks them again: the departure at least the minimum lead from
// now, both times inside the local window (05:00–22:59 Asia/Beirut), the latest arrival no earlier than the
// departure plus the usual drive and no more than the span after it. Pure: the clock and the settings are
// arguments, and the business zone is lib/time.ts's, so nothing depends on the phone's zone. The answers are
// 03 §1.3's codes with what the field error needs (S0-101), never sentences.
import { formatTime } from '../../lib/time';
import type { TripDirection } from '../../ui';
import { beirutDate, beirutInstant, type LocalDate } from './when';

/** `trip.local_time_window`'s default (03 §1.6): the phone cannot read the setting, and the server checks again. */
export const LOCAL_TIME_WINDOW = { start: '05:00', end: '22:59' };

/**
 * Where a time picker opens on `day`: the Beirut time of day of `want`, brought inside the window, so that it is a
 * time the server takes where the day has one. `earliest` and `latest` are the server's first and last instants.
 */
export function pickerTime(
  day: LocalDate,
  { want, earliest, latest }: { want: Date; earliest: Date; latest: Date },
  window: PublishRules['localTimeWindow'] = LOCAL_TIME_WINDOW,
): Date {
  const { start, end } = window;
  let time = formatTime(want);
  if (time < start) time = start;
  else if (time > end) {
    time = day === beirutDate(earliest) && beirutInstant(day, end) >= earliest ? end : start;
  }
  if (beirutInstant(day, time) > latest) {
    const last = formatTime(latest);
    time = last < start ? start : last;
  }
  return beirutInstant(day, time);
}

/** `trip.local_time_window`'s default (03 §1.6): the phone cannot read the setting, and the server checks again. */
export const LOCAL_TIME_WINDOW = { start: '05:00', end: '22:59' };

/** The settings the rules read (03 §1.6), as `app_settings` holds them. */
export interface PublishRules {
  /** `trip.publish_min_lead`, in minutes. */
  minLeadMinutes: number;
  /** `trip.local_time_window`: the first and the last local minute, "HH:MM". */
  localTimeWindow: { start: string; end: string };
  /** `trip.max_promise_span`, in hours. */
  maxPromiseSpanHours: number;
  /** `trip.publish_horizon`, in days of 24 h from now. */
  publishHorizonDays: number;
}

export interface TripDraftTimes {
  direction: TripDirection;
  departureAt: Date;
  /** The promise of a trip to the campus; a trip from it has none. */
  latestArrivalAt?: Date;
  /** The quote's `duration_s`; absent until `trip-quote` answers. */
  usualDurationS?: number;
  /** A weekly draft: the horizon bounds what the server materialises, never what it accepts. */
  weekly?: boolean;
}

export type DraftTimeField = 'departure' | 'latestArrival';

export type DraftTimeIssue =
  | {
      field: 'departure';
      code: 'horizon_exceeded';
      rule: 'min_lead';
      minutes: number;
      earliest: Date;
    }
  | {
      field: 'departure';
      code: 'horizon_exceeded';
      rule: 'horizon';
      days: number;
      latest: Date;
    }
  | { field: DraftTimeField; code: 'invalid_input'; rule: 'local_time_window' }
  | { field: 'latestArrival'; code: 'invalid_input'; rule: 'max_promise_span' }
  | { field: 'latestArrival'; code: 'promise_impossible'; minutes: number; earliest: Date };

const MINUTE_MS = 60_000;
/** The minute of the day in Beirut, 0 to 1439, read through lib/time.ts's one Beirut clock. */
function beirutMinute(at: Date): number {
  return minuteOf(formatTime(at));
}

/** "HH:MM" as a minute of the day. */
function minuteOf(time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  return (hour ?? Number.NaN) * 60 + (minute ?? Number.NaN);
}

export function outsideWindow(at: Date, window: PublishRules['localTimeWindow']): boolean {
  const minute = beirutMinute(at);
  // Written so that a window that cannot be read refuses every time.
  return !(minute >= minuteOf(window.start) && minute <= minuteOf(window.end));
}

/** The first whole minute at or after an instant: the time fields hold minutes. */
function nextMinute(ms: number): Date {
  return new Date(Math.ceil(ms / MINUTE_MS) * MINUTE_MS);
}

/** The faults of the draft's times, the departure's first; none when it may go on. */
export function validateDraftTimes(
  draft: TripDraftTimes,
  now: Date,
  rules: PublishRules,
): DraftTimeIssue[] {
  const issues: DraftTimeIssue[] = [];
  const departure = draft.departureAt.getTime();

  if (departure < now.getTime() + rules.minLeadMinutes * MINUTE_MS) {
    issues.push({
      field: 'departure',
      code: 'horizon_exceeded',
      rule: 'min_lead',
      minutes: rules.minLeadMinutes,
      earliest: nextMinute(now.getTime() + rules.minLeadMinutes * MINUTE_MS),
    });
  }
  const horizon = now.getTime() + rules.publishHorizonDays * 24 * 60 * MINUTE_MS;
  if (draft.weekly !== true && departure > horizon) {
    issues.push({
      field: 'departure',
      code: 'horizon_exceeded',
      rule: 'horizon',
      days: rules.publishHorizonDays,
      // The time fields hold minutes: the last whole one at or before the horizon.
      latest: new Date(Math.floor(horizon / MINUTE_MS) * MINUTE_MS),
    });
  }
  if (outsideWindow(draft.departureAt, rules.localTimeWindow)) {
    issues.push({ field: 'departure', code: 'invalid_input', rule: 'local_time_window' });
  }

  if (draft.direction !== 'to_campus' || draft.latestArrivalAt === undefined) return issues;
  const arrival = draft.latestArrivalAt.getTime();
  const durationMs = (draft.usualDurationS ?? 0) * 1000;
  if (arrival < departure + durationMs) {
    issues.push({
      field: 'latestArrival',
      code: 'promise_impossible',
      minutes: Math.ceil(durationMs / MINUTE_MS),
      earliest: nextMinute(departure + durationMs),
    });
  }
  if (arrival > departure + rules.maxPromiseSpanHours * 60 * MINUTE_MS) {
    issues.push({ field: 'latestArrival', code: 'invalid_input', rule: 'max_promise_span' });
  }
  if (outsideWindow(draft.latestArrivalAt, rules.localTimeWindow)) {
    issues.push({ field: 'latestArrival', code: 'invalid_input', rule: 'local_time_window' });
  }
  return issues;
}
