// One seat's cost share for a trip not yet published (preview_seat_share; 05 M20, x3-pricing-impact §4.2). Cost
// sharing off and a failed read give nothing: publishing never waits on it.
import { previewSeatShare, type SeatPreview } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabase';

const READ_TIMEOUT_MS = 10_000;

export function useSeatPreview(
  routeQuoteId: string | null,
  vehicleId: string | null,
  departureAt: string | null,
  /** The car's model and year: an edit keeps the car's id and changes its figure. */
  carModel = '',
): SeatPreview | null {
  // What the amount is for, the quote aside: a re-asked quote is the same trip, so its amount stays up meanwhile.
  const trip = `${vehicleId}|${carModel}|${departureAt}`;
  const [read, setRead] = useState<{ trip: string; share: SeatPreview | null } | null>(null);

  useEffect(() => {
    if (routeQuoteId === null || departureAt === null) return undefined;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), READ_TIMEOUT_MS);
    let live = true;
    void Promise.resolve()
      .then(() =>
        previewSeatShare(getSupabase(), { routeQuoteId, vehicleId, departureAt }, abort.signal),
      )
      .then((result) => {
        if (live && result.error === null) {
          setRead({ trip: `${vehicleId}|${carModel}|${departureAt}`, share: result.data.share });
        }
      })
      .catch(() => undefined)
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [routeQuoteId, vehicleId, departureAt, carModel]);

  return read?.trip === trip ? read.share : null;
}
