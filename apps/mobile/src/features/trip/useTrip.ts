// M26's read (05 M26 Reads; B28 part 4): get_trip through @cousj/api-client under 05 §4.4's 10 s, as
// usePersonCard reads its card (B26). `not_found`, the server's one answer for a trip the caller may not see,
// is its own state, so the route hands it to the passenger's view (a prospect reads the find session's row);
// an id that is not a UUID is notFound with no call. A read left behind (another id, the page gone) is
// aborted and its answer dropped. refetch() reads again and keeps the shown trip until the new answer comes
// (after a request is sent or withdrawn, B31), and keeps it when that answer is a failure to answer (05 M36 S-OFF);
// an error of a first read stays, retrying, until the next answer (07 ErrorState).
import {
  getTrip,
  type DriverTrip,
  type PassengerTrip,
  type RequesterTrip,
  type RpcResult,
} from '@cousj/api-client';
import { useCallback, useEffect, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';

export const TRIP_READ_TIMEOUT_MS = 10_000;

export type TripQuery =
  | { status: 'loading' }
  | { status: 'notFound' }
  | { status: 'error'; error: AppError; retrying: boolean }
  | { status: 'ready'; trip: DriverTrip | PassengerTrip | RequesterTrip };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FAILED: TripQuery = {
  status: 'error',
  error: { code: 'unknown', params: {} },
  retrying: false,
};

function tripQuery(result: RpcResult<DriverTrip | PassengerTrip | RequesterTrip>): TripQuery {
  if (result.error === null) return { status: 'ready', trip: result.data };
  if (result.error.code === 'not_found') return { status: 'notFound' };
  return { status: 'error', error: result.error, retrying: false };
}

export function useTrip(tripId: string): { query: TripQuery; refetch: () => void } {
  // The state names the trip it belongs to, so another trip's page is never shown under this one.
  const [state, setState] = useState<{ tripId: string; query: TripQuery } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!UUID.test(tripId)) return undefined;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TRIP_READ_TIMEOUT_MS);
    void getTrip(getSupabase(), tripId, controller.signal)
      .then(tripQuery, (): TripQuery => FAILED)
      .then((query) => {
        if (!live) return;
        // A re-read that got no answer keeps the trip already shown (05 M36 S-OFF, §9.1): the day's stops, code and
        // buttons stay. Only a first read has nothing to keep, and the server's own answers (not found) still show.
        setState((last) =>
          query.status === 'error' && last?.tripId === tripId && last.query.status === 'ready'
            ? last
            : { tripId, query },
        );
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tripId, attempt]);
  const refetch = useCallback(() => {
    setState((last) =>
      last !== null && last.query.status === 'error'
        ? { ...last, query: { ...last.query, retrying: true } }
        : last,
    );
    setAttempt((count) => count + 1);
  }, []);
  if (!UUID.test(tripId)) return { query: { status: 'notFound' }, refetch };
  return { query: state?.tripId === tripId ? state.query : { status: 'loading' }, refetch };
}
