// What each request on my trip adds, for M13's cards (05 M13): the list carries no detour, so each to-campus
// request is asked its insert quote (the one M29 asks), one after the other, each under 10 s. A quote is kept
// for the trip as it was read: a changed trip is asked again and its old effect dropped. A failed quote leaves
// its card without the effect line and is asked again on the next read; M29 asks again and says what failed.
// The quote limit (30 a minute, 03 §4.3) is shared with M29, publish and the pin picker, so one read asks at
// most QUOTES_PER_READ and stops at `rate_limited`; the next read asks the rest.
import type { InsertQuote } from '@cousj/api-client';
import { useEffect, useRef, useState } from 'react';
import { INSERT_QUOTE_LIMIT_MS, type InsertQuoter } from './insert-quote';
import type { ToAnswerItem } from './types';

function withEffect(item: ToAnswerItem, quote: InsertQuote | undefined): ToAnswerItem {
  if (item.kind !== 'request' || quote === undefined || quote.campusEtaAt === null) return item;
  const lateByS = quote.lateByS ?? 0;
  return {
    ...item,
    // Rounded as M29 rounds them (insert-quote.ts quotedDetail).
    extraMinutes: Math.round(quote.detourS / 60),
    campusEtaAt: quote.campusEtaAt,
    ...(quote.breaksPromise && lateByS > 0 && item.promiseAt !== undefined
      ? { lateRisk: { minutes: Math.ceil(lateByS / 60), promiseAt: item.promiseAt } }
      : {}),
  };
}

export const QUOTES_PER_READ = 5;

type RequestItem = Extract<ToAnswerItem, { kind: 'request' }>;

const quoteKey = (item: RequestItem) => `${item.id}:${item.tripVersion ?? ''}`;

/** `items` must keep its identity between reads: a new array is a new read. */
export function useRowEffects(
  items: readonly ToAnswerItem[],
  quoter: InsertQuoter,
): ToAnswerItem[] {
  const [quotes, setQuotes] = useState<ReadonlyMap<string, InsertQuote>>(new Map());
  const held = useRef(quotes);
  // When each row last failed, as a count: rows not yet tried go first, then the longest waiting.
  const failed = useRef(new Map<string, number>());
  const failures = useRef(0);
  useEffect(() => {
    held.current = quotes;
  }, [quotes]);
  useEffect(() => {
    const wanted = items
      .filter((item): item is RequestItem => item.kind === 'request')
      .filter((item) => item.trip.direction === 'to_campus' && !held.current.has(quoteKey(item)))
      .sort(
        (a, b) => (failed.current.get(quoteKey(a)) ?? 0) - (failed.current.get(quoteKey(b)) ?? 0),
      )
      .slice(0, QUOTES_PER_READ);
    if (wanted.length === 0) return undefined;
    let live = true;
    let controller = new AbortController();
    void (async () => {
      for (const item of wanted) {
        if (!live) return;
        controller = new AbortController();
        // Quoted, or stopped by the shared limit: neither says the row itself fails.
        let spared = false;
        const timer = setTimeout(() => controller.abort(), INSERT_QUOTE_LIMIT_MS);
        try {
          const result = await quoter(item.id, controller.signal);
          if (!live) return;
          if (result.error === null) {
            spared = true;
            setQuotes((all) => new Map(all).set(quoteKey(item), result.data));
          } else if (result.error.code === 'rate_limited') {
            spared = true;
            return;
          }
        } catch {
          // The card stays without its effect line.
        } finally {
          clearTimeout(timer);
          // A run cut short by a new read says nothing about the row.
          if (live && !spared) failed.current.set(quoteKey(item), ++failures.current);
        }
      }
    })();
    return () => {
      live = false;
      controller.abort();
    };
  }, [items, quoter]);
  return items.map((item) =>
    item.kind === 'request' ? withEffect(item, quotes.get(quoteKey(item))) : item,
  );
}
