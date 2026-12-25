// M40's read (05 M40 Reads; B38): get_trip_wrap_up through @cousj/api-client under 05 §4.4's 10 s, as useTrip reads a
// trip. It is read once the trip has arrived (`status` is null before), and again when the trip's status changes
// (arrived to completed) or after a failed read (refetch). A read left behind (another trip or status, the page gone)
// is aborted and its answer dropped. An error stays, retrying, until the next answer. Nothing here is logged or kept.
import { getTripWrapUp, type RpcResult, type TripWrapUp } from '@cousj/api-client';
import { useCallback, useEffect, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { useNotificationTick } from '../../lib/notification-signal';
import { getSupabase } from '../../lib/supabase';

export const WRAP_UP_READ_TIMEOUT_MS = 10_000;

export type WrapUpQuery =
  | { status: 'loading' }
  | { status: 'error'; error: AppError; retrying: boolean }
  | { status: 'ready'; wrapUp: TripWrapUp };

const FAILED: WrapUpQuery = {
  status: 'error',
  error: { code: 'unknown', params: {} },
  retrying: false,
};

function queryOf(result: RpcResult<TripWrapUp>): WrapUpQuery {
  return result.error === null
    ? { status: 'ready', wrapUp: result.data }
    : { status: 'error', error: result.error, retrying: false };
}

export function useWrapUp(
  tripId: string,
  status: string | null,
): { query: WrapUpQuery; refetch: () => void } {
  // The state names the trip it belongs to, so another trip's result is never shown. A status change (arrived to
  // completed) reads again but keeps the result on screen until the new answer, and a failed second read keeps it.
  const [state, setState] = useState<{ tripId: string; query: WrapUpQuery } | null>(null);
  const [attempt, setAttempt] = useState(0);
  // A contest decided (or opened by the other side) reaches the member's user: topic alone, and the trip stays
  // arrived: the result is read again on that signal (05 §7.2 ['wrapUp'], §8): once per signal, the one in flight
  // dropped, and none for a signal raised before this opened.
  const tick = useNotificationTick();
  useEffect(() => {
    if (status === null) return undefined;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WRAP_UP_READ_TIMEOUT_MS);
    void getTripWrapUp(getSupabase(), tripId, controller.signal)
      .then(queryOf, (): WrapUpQuery => FAILED)
      .then((query) => {
        if (!live) return;
        setState((was) =>
          query.status === 'error' && was?.tripId === tripId && was.query.status === 'ready'
            ? was
            : { tripId, query },
        );
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tripId, status, attempt, tick]);
  const refetch = useCallback(() => {
    setState((last) =>
      last !== null && last.query.status === 'error'
        ? { ...last, query: { ...last.query, retrying: true } }
        : last,
    );
    setAttempt((count) => count + 1);
  }, []);
  return { query: state?.tripId === tripId ? state.query : { status: 'loading' }, refetch };
}
