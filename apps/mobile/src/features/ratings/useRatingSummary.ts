// The caller's own rating summary (05 M49, M15; B76): get_my_rating_summary through @cousj/api-client under 05 §4.4's
// 10 s, as usePendingRatings reads, and again on each later focus; a failed re-read keeps the last answer. `on: false` while features.ratings is off, so nothing offers the screen.
import { getMyRatingSummary, type RatingSummary, type RpcResult } from '@cousj/api-client';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';

const READ_TIMEOUT_MS = 10_000;

export type RatingSummaryQuery =
  | { status: 'loading' }
  | { status: 'error'; error: AppError }
  | { status: 'ready'; summary: RatingSummary };

const FAILED: RatingSummaryQuery = { status: 'error', error: { code: 'unknown', params: {} } };

const queryOf = (result: RpcResult<RatingSummary>): RatingSummaryQuery =>
  result.error === null
    ? { status: 'ready', summary: result.data }
    : { status: 'error', error: result.error };

export function useRatingSummary(): { query: RatingSummaryQuery; refetch: () => void } {
  const [query, setQuery] = useState<RatingSummaryQuery>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
    void (async () => getMyRatingSummary(getSupabase(), controller.signal))()
      .then(queryOf, () => FAILED)
      .then((next) => {
        if (!live) return;
        setQuery((last) => (next.status === 'error' && last.status === 'ready' ? last : next));
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);
  const refetch = useCallback(() => {
    setQuery({ status: 'loading' });
    setAttempt((count) => count + 1);
  }, []);
  // The first focus is the first read's; each later one reads again.
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focused.current) setAttempt((count) => count + 1);
      focused.current = true;
    }, []),
  );
  return { query, refetch };
}
