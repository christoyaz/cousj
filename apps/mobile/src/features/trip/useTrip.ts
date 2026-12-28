// M26's read (05 M26 Reads; B28 part 4): get_trip through @cousj/api-client under 05 §4.4's 10 s, as
// usePersonCard reads its card (B26). `not_found`, the server's one answer for a trip the caller may not see,
// is its own state, so the route hands it to the passenger's view (a prospect reads the find session's row);
// an id that is not a UUID is notFound with no call. A read left behind (another id, the page gone) is
// aborted and its answer dropped. refetch() reads again and keeps the shown trip until the new answer comes
// (after a request is sent or withdrawn, B31); an error stays, retrying, until then (07 ErrorState). The trip day
// asks for more (`keepOnFailure`): a re-read that got no answer keeps the trip already shown (05 M36 S-OFF, §9.1).
import {
  getTrip,
  type DriverTrip,
  type PassengerTrip,
  type RequesterTrip,
  type RpcResult,
} from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { applyTripPage } from '../offline-card';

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

/** The failures that are no answer: the network, the 10 s, a filter, a fault. A refusal the client reads by its code is an answer (a refused token reads as `unknown`, and the boot gate then follows the sign-out). */
const NO_ANSWER: ReadonlySet<AppError['code']> = new Set([
  'network',
  'timeout',
  'edge_blocked',
  'unknown',
]);

export interface TripReadOptions {
  /**
   * A re-read that gets no answer keeps the trip already shown, and says so (`stale`), instead of the full-page error
   * (the trip day, 05 M36 S-OFF and §9.1: the last loaded stops and times stay). A refusal of the server (a member
   * suspended meanwhile, `not_found`) is an answer and still shows. A first read has nothing to keep.
   */
  keepOnFailure?: boolean;
}
// `refetch` is the background read (a signal, the return to the front). `reload` is the read after the member's own
// write (cancel, withdraw): it never keeps the old page, so a lost answer shows the error and Try again.

export function useTrip(
  tripId: string,
  options: TripReadOptions = {},
): { query: TripQuery; refetch: () => void; reload: () => void; stale: boolean } {
  const keepOnFailure = options.keepOnFailure === true;
  // The state names the trip it belongs to, so another trip's page is never shown under this one.
  const [state, setState] = useState<{ tripId: string; query: TripQuery; stale: boolean } | null>(
    null,
  );
  const [attempt, setAttempt] = useState(0);
  // The next read follows the member's own write: a read that gets no answer is shown, with its way to try again.
  const strictNext = useRef(false);
  useEffect(() => {
    if (!UUID.test(tripId)) return undefined;
    const keep = keepOnFailure && !strictNext.current;
    strictNext.current = false;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TRIP_READ_TIMEOUT_MS);
    void getTrip(getSupabase(), tripId, controller.signal)
      .then(tripQuery, (): TripQuery => FAILED)
      .then((query) => {
        // X7: what the page says also goes for the saved offline card, even if the page was left meanwhile.
        if (query.status === 'ready') void applyTripPage(tripId, query.trip, new Date());
        if (query.status === 'notFound') void applyTripPage(tripId, 'gone', new Date());
        return query;
      })
      .then((query) => {
        if (!live) return;
        setState((last) =>
          keep &&
          query.status === 'error' &&
          NO_ANSWER.has(query.error.code) &&
          last?.tripId === tripId &&
          (last.query.status === 'ready' || last.query.status === 'notFound')
            ? { ...last, stale: true }
            : { tripId, query, stale: false },
        );
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tripId, attempt, keepOnFailure]);
  const refetch = useCallback(() => {
    setState((last) =>
      last !== null && last.query.status === 'error'
        ? { ...last, query: { ...last.query, retrying: true } }
        : last,
    );
    setAttempt((count) => count + 1);
  }, []);
  const reload = useCallback(() => {
    strictNext.current = true;
    refetch();
  }, [refetch]);
  if (!UUID.test(tripId)) return { query: { status: 'notFound' }, refetch, reload, stale: false };
  const mine = state?.tripId === tripId ? state : null;
  return {
    query: mine?.query ?? { status: 'loading' },
    refetch,
    reload,
    stale: mine?.stale ?? false,
  };
}
