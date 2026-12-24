// What each request on my trip adds, for M13's cards (05 M13): the list carries no detour, so each to-campus
// request is asked its insert quote (the one M29 asks), one after the other, each under 10 s. A quote that fails
// leaves its card without the effect line; M29 asks again and says what failed.
import type { InsertQuote } from '@cousj/api-client';
import { useEffect, useState } from 'react';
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

export function useRowEffects(
  items: readonly ToAnswerItem[],
  quoter: InsertQuoter,
): ToAnswerItem[] {
  const [quotes, setQuotes] = useState<ReadonlyMap<string, InsertQuote>>(new Map());
  // The requests to quote, as one string: a read that brings the same rows asks nothing again.
  const wanted = items
    .filter((item) => item.kind === 'request' && item.trip.direction === 'to_campus')
    .map((item) => item.id)
    .join(',');
  useEffect(() => {
    if (wanted === '') return undefined;
    let live = true;
    let controller = new AbortController();
    void (async () => {
      for (const id of wanted.split(',')) {
        if (!live) return;
        controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), INSERT_QUOTE_LIMIT_MS);
        try {
          const result = await quoter(id, controller.signal);
          if (live && result.error === null) {
            setQuotes((held) => new Map(held).set(id, result.data));
          }
        } catch {
          // The card stays without its effect line.
        } finally {
          clearTimeout(timer);
        }
      }
    })();
    return () => {
      live = false;
      controller.abort();
    };
  }, [wanted, quoter]);
  return items.map((item) => withEffect(item, quotes.get(item.id)));
}
