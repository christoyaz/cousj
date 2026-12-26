// The rides still to rate (05 M48, M40; B75): list_pending_ratings through @cousj/api-client under 05 §4.4's 10 s, as
// useWrapUp reads. It reads while `on`, again after `refetch` or a new `key`; a read left behind is aborted and its answer dropped.
// The list is empty while features.ratings is off, so nothing offers to rate.
import { listPendingRatings, type PendingRating, type RpcResult } from '@cousj/api-client';
import { useCallback, useEffect, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';

const READ_TIMEOUT_MS = 10_000;

export type PendingRatingsQuery =
  | { status: 'loading' }
  | { status: 'error'; error: AppError }
  | { status: 'ready'; rides: PendingRating[] };

const FAILED: PendingRatingsQuery = { status: 'error', error: { code: 'unknown', params: {} } };

const queryOf = (result: RpcResult<PendingRating[]>): PendingRatingsQuery =>
  result.error === null
    ? { status: 'ready', rides: result.data }
    : { status: 'error', error: result.error };

export function usePendingRatings(
  on: boolean,
  key = '',
): {
  query: PendingRatingsQuery;
  refetch: () => void;
} {
  const [query, setQuery] = useState<PendingRatingsQuery>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
    void (async () => listPendingRatings(getSupabase(), controller.signal))()
      .then(queryOf, () => FAILED)
      .then((next) => {
        // A re-read that fails keeps what was shown (05 §4.1 S-ERR); `refetch` starts from loading.
        if (live)
          setQuery((shown) => (next.status === 'error' && shown.status === 'ready' ? shown : next));
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [on, attempt, key]);
  const refetch = useCallback(() => {
    setQuery({ status: 'loading' });
    setAttempt((count) => count + 1);
  }, []);
  return { query, refetch };
}
