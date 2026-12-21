// The active campuses' points for Home's map (05 M11), read once per mount through @cousj/api-client's
// listCampusPoints under 05 §4.4's 10 s (the limit useActiveCampuses uses). A read left behind when the screen
// goes is aborted and its answer dropped. There is no retry: a failed read is `error`, and Home leaves the map out
// while the card keeps working.
import { listCampusPoints, type CampusPoint } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
import { CAMPUSES_READ_TIMEOUT_MS } from './useActiveCampuses';

export type CampusPointsQuery =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; points: readonly CampusPoint[] };

export function useCampusPoints(): CampusPointsQuery {
  const [query, setQuery] = useState<CampusPointsQuery>({ status: 'loading' });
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
        if (live) setQuery(next);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);
  return query;
}
