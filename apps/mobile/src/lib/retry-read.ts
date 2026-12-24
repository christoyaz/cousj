// A read that failed and left the page with nothing to tap (B36, DS-09 walk): the page tries it again twice, a few
// seconds apart, as the pickup code does (usePickupCode), and then leaves it. The count goes into the read's effect
// as a dependency, so each try is the effect's own read, aborted and dropped like any other when the page goes. A read
// with an error and a Try again button needs none of this (useTrip, useMyTrips); this is for the reads that fail
// silently: Home's campus points, Help's address, the pin picker's lists, the cancelled seat's row.
import { useEffect, useState } from 'react';

export const RETRY_AFTER_MS = 4_000;
export const RETRIES = 2;

/**
 * How many times the read has been tried again for `key`: 0 at first, then 1 and 2. `failedAt` is the try that failed
 * (0 for the first read, 1 for the first try again), or null while nothing failed or the last try answered; the next
 * try starts RETRY_AFTER_MS after that failure, and only if the failure is of the try now counted, so a try still
 * under way is never cut short by the wait of the one before. A new key, or the first key coming back, starts at 0.
 */
export function useReadAgainAfterFailure(failedAt: number | null, key: string): number {
  const [tried, setTried] = useState({ key, n: 0 });
  // Another key: the count starts again (set while rendering, so the old key's count is never shown).
  if (tried.key !== key) setTried({ key, n: 0 });
  const n = tried.key === key ? tried.n : 0;
  useEffect(() => {
    if (failedAt !== n || n >= RETRIES) return undefined;
    const later = setTimeout(() => {
      setTried({ key, n: n + 1 });
    }, RETRY_AFTER_MS);
    return () => {
      clearTimeout(later);
    };
  }, [failedAt, n, key]);
  return n;
}
