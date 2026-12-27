// The cost shares of the trips on a page, by trip id (get_trip_prices, at most 50 a call). Cost sharing off, a trip
// the member may not see and a failed read give no entry: a page never waits on it.
import { getTripPrices, type TripPrice } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabase';

const READ_TIMEOUT_MS = 10_000;
const MAX_TRIPS = 50;
const NONE: ReadonlyMap<string, TripPrice> = new Map();

/** `asOf` changes when the page's own rows were read again: the amounts are then read again too, and the ones
 * shown stay until the new answer. */
export function useTripCosts(
  tripIds: readonly string[],
  asOf?: unknown,
): ReadonlyMap<string, TripPrice> {
  // The ids as one string: a new list with the same trips does not read again.
  const asked = tripIds.slice(0, MAX_TRIPS).join(',');
  const [read, setRead] = useState<{ asked: string; costs: ReadonlyMap<string, TripPrice> }>({
    asked: '',
    costs: NONE,
  });

  useEffect(() => {
    if (asked === '') return undefined;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), READ_TIMEOUT_MS);
    let live = true;
    void Promise.resolve()
      .then(() => getTripPrices(getSupabase(), asked.split(','), abort.signal))
      .then((result) => {
        if (live && result.error === null) {
          setRead({ asked, costs: new Map(result.data.map((row) => [row.tripId, row])) });
        }
      })
      .catch(() => undefined)
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [asked, asOf]);

  return read.asked === asked ? read.costs : NONE;
}
