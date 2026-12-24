// The page of a seat the driver cancelled (05 M26's state strip; DS-09; B36). get_trip answers not_found to a
// passenger once the seat is cancelled (02 §5.3), so the page asks the member's own Trips rows (list_my_trips,
// the Trips tab's read, 05 M12: the next 31 days and the last 30) for the seat on this trip. Only a seat the
// driver cancelled with a driver the member may still see counts: a seat the member cancelled, a trip no row
// names and a read with no answer all say "none", and the page keeps what it showed ("no longer available", or
// the trip the search remembers); a read that failed is tried again twice, a few seconds apart (B36, DS-09 walk).
// The server lists a cancelled seat for 24 hours after the cancel, hides it
// until the trip's departure, and lists it again after, for the 30 days of M12's Past. Switched off, it reads
// nothing (the seat the member cancelled on this page is known).
import { listMyTrips, type MyTrip } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { useReadAgainAfterFailure } from '../../lib/retry-read';
import { getSupabase } from '../../lib/supabase';

const READ_TIMEOUT_MS = 10_000;
const DAY_MS = 86_400_000;
const UPCOMING_DAYS = 31;
const PAST_DAYS = 30;

/** A seat of the member's, the driver's cancel is told by its status. */
export type CancelledSeat = Extract<MyTrip, { side: 'riding' }>;

export type CancelledSeatQuery =
  { status: 'loading' } | { status: 'none' } | { status: 'cancelled'; seat: CancelledSeat };

const NONE: CancelledSeatQuery = { status: 'none' };

function cancelledSeat(rows: readonly MyTrip[], tripId: string): CancelledSeat | null {
  for (const row of rows) {
    if (
      row.tripId === tripId &&
      row.side === 'riding' &&
      row.status === 'cancelled_by_driver' &&
      row.driver !== null
    ) {
      return row;
    }
  }
  return null;
}

export function useCancelledSeat(tripId: string, now: Date, enabled: boolean): CancelledSeatQuery {
  // The state names the trip it belongs to, so another trip's answer is never shown for this one.
  const [state, setState] = useState<{
    tripId: string;
    query: CancelledSeatQuery;
    /** The try that failed (0 is the first read), or null. */
    failedAt: number | null;
  } | null>(null);
  const [at] = useState(() => now.getTime());
  const tries = useReadAgainAfterFailure(state?.tripId === tripId ? state.failedAt : null, tripId);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
    const read = (from: number, to: number) =>
      listMyTrips(
        getSupabase(),
        { from: new Date(from), to: new Date(to), role: 'riding' },
        controller.signal,
      );
    // Started inside a promise, so a client that cannot be reached is "none" too.
    void Promise.resolve()
      .then(() =>
        Promise.all([read(at, at + UPCOMING_DAYS * DAY_MS), read(at - PAST_DAYS * DAY_MS, at)]),
      )
      .then(
        ([upcoming, past]) => {
          if (upcoming.error !== null || past.error !== null)
            return { query: NONE, failedAt: tries };
          const seat = cancelledSeat([...upcoming.data, ...past.data], tripId);
          return {
            query: seat === null ? NONE : ({ status: 'cancelled', seat } as const),
            failedAt: null,
          };
        },
        () => ({ query: NONE, failedAt: tries }),
      )
      .then((answer) => {
        if (live) setState({ tripId, ...answer });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tripId, at, enabled, tries]);
  if (!enabled) return NONE;
  return state !== null && state.tripId === tripId ? state.query : { status: 'loading' };
}
