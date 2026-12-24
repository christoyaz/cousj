// The publish draft's time rules (05 M18 "Validation", on M16 since S0-100; 03 §4.2 step 6, DL-6, DL-16),
// checked on the phone before the server checks them again: the departure at least the minimum lead from
// now, both times inside the local window (05:00–22:59 Asia/Beirut), the latest arrival no earlier than the
// departure plus the usual drive and no more than the span after it. Pure: the clock and the settings are
// arguments, and the business zone is lib/time.ts's, so nothing depends on the phone's zone. The answers are
// 03 §1.3's codes with what the field error needs (S0-101), never sentences.
import { formatTime } from '../../lib/time';
import type { TripDirection } from '../../ui';

/** The settings the rules read (03 §1.6), as `app_settings` holds them. */
export interface PublishRules {
  /** `trip.publish_min_lead`, in minutes. */
  minLeadMinutes: number;
  /** `trip.local_time_window`: the first and the last local minute, "HH:MM". */
  localTimeWindow: { start: string; end: string };
  /** `trip.max_promise_span`, in hours. */
  maxPromiseSpanHours: number;
}

export interface TripDraftTimes {
  direction: TripDirection;
  departureAt: Date;
  /** The promise of a trip to the campus; a trip from it has none. */
  latestArrivalAt?: Date;
  /** The quote's `duration_s`; absent until `trip-quote` answers. */
  usualDurationS?: number;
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
  | { field: 'departure'; code: 'horizon_exceeded'; rule: 'horizon'; latest: Date }
  | { field: DraftTimeField; code: 'invalid_input'; rule: 'local_time_window' }
  | { field: 'latestArrival'; code: 'invalid_input'; rule: 'max_promise_span' }
  | { field: 'latestArrival'; code: 'promise_impossible'; minutes: number; earliest: Date };

const MINUTE_MS = 60_000;
/** `trip.publish_horizon` (03 §1.6, §4.2): 7 days of 24 h from now, as the server counts it. */
const HORIZON_MS = 7 * 24 * 60 * MINUTE_MS;
/** The minute of the day in Beirut, 0 to 1439, read through lib/time.ts's one Beirut clock. */
function beirutMinute(at: Date): number {
  return minuteOf(formatTime(at));
}

/** "HH:MM" as a minute of the day. */
function minuteOf(time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  return (hour ?? Number.NaN) * 60 + (minute ?? Number.NaN);
}

function outsideWindow(at: Date, window: PublishRules['localTimeWindow']): boolean {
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
  // The last day's chip also holds times past the horizon: said here, not after Publish.
  if (departure > now.getTime() + HORIZON_MS) {
    issues.push({
      field: 'departure',
      code: 'horizon_exceeded',
      rule: 'horizon',
      latest: new Date(now.getTime() + HORIZON_MS),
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
