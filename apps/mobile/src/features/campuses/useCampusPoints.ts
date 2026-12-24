// The active campuses' points for Home's map (05 M11), read through @cousj/api-client's listCampusPoints under
// 05 §4.4's 10 s (the limit useActiveCampuses uses). A read left behind when the screen goes is aborted and its
// answer dropped. A failed read is `error`, and Home leaves the map out while the card keeps working; it is read
// again twice, a few seconds apart (B36, DS-09 walk), and once more whenever the connection comes back, since Home
// is a tab and never mounts again.
import { listCampusPoints, type CampusPoint } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { getConnection, subscribeConnection } from '../../lib/connection';
import { useReadAgainAfterFailure } from '../../lib/retry-read';
import { getSupabase } from '../../lib/supabase';
import { CAMPUSES_READ_TIMEOUT_MS } from './useActiveCampuses';

export type CampusPointsQuery =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; points: readonly CampusPoint[] };

export function useCampusPoints(): CampusPointsQuery {
  const [query, setQuery] = useState<CampusPointsQuery>({ status: 'loading' });
  // Moves when the connection comes back after a failed read.
  const [attempt, setAttempt] = useState(0);
  // The try that last failed, for the wait before the next one.
  const [failedAt, setFailedAt] = useState<number | null>(null);
  const tries = useReadAgainAfterFailure(failedAt, 'campus-points');
  const failed = query.status === 'error';
  useEffect(() => {
    if (!failed) return undefined;
    let was = getConnection().offline;
    return subscribeConnection(() => {
      const { offline } = getConnection();
      if (was && !offline) {
        // The waiting try is dropped, so it cannot cut this read short.
        setFailedAt(null);
        setAttempt((n) => n + 1);
      }
      was = offline;
    });
  }, [failed]);
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CAMPUSES_READ_TIMEOUT_MS);
    // A client that cannot be made, or a read that rejected, is an error like a refusal: nothing it said is kept.
    void Promise.resolve()
      .then(() => listCampusPoints(getSupabase(), controller.signal))
      .then(
        (result): CampusPointsQuery =>
          result.error === null ? { status: 'ready', points: result.data } : { status: 'error' },
        (): CampusPointsQuery => ({ status: 'error' }),
      )
      .then((next) => {
        if (!live) return;
        setQuery(next);
        setFailedAt(next.status === 'error' ? tries : null);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tries, attempt]);
  return query;
}
