// M28's read (05 M28 Reads, §4.4; B32): search_passenger_requests through @cousj/api-client under 05 §4.4's 10 s,
// as useTrip reads get_trip. Each row carries `invited`, true while the driver's own invite from that pin is
// pending, so the sheet shows "Invited" again after a reload. The server rate-limits this call (08 §14.2: per
// 10 minutes and per day), so the hook reads once per trip and again only when asked: no read on each focus,
// unlike the tabs. `markInvited` shows a row as invited at once, after an invite was sent, without a second
// read; `dropPin` takes a row away once the server says the pin is gone (the invite's not_found). `not_found` (a trip that is not the caller's, the server's one answer for it) is its own state; an id
// that is not a UUID is notFound with no call. A read left behind (another trip, the page gone) is aborted and its
// answer dropped. refetch() reads again and keeps the shown rows until the new answer comes; an error stays,
// retrying, until then (07 ErrorState).
// The pins are refined before they are shown (04 §2.6), so no row moves under the driver's finger: one
// trip-quote `refine` call for the first ten, ranked by the refined detour, then the time fit. A pin the refine
// leaves out (too far a detour) goes, unless the driver's invite to it is pending. A refine that fails, stalls or
// answers with estimates only leaves the rows as the search gave them.
import {
  getPinRefine,
  searchPassengerRequests,
  type PassengerPin,
  type RpcResult,
} from '@cousj/api-client';
import { PIN_REFINE_MAX, type RefinedPin } from '@cousj/schemas';
import { useCallback, useEffect, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';

export const PASSENGER_PINS_TIMEOUT_MS = 10_000;
/** The longest the rows wait for the refine (04 §2.8: 800 ms warm), inside the read's own limit. */
export const PIN_REFINE_TIMEOUT_MS = 5_000;

/** A row of M28: the searched pin, with the refine's numbers when it gave them. */
export type ListedPin = PassengerPin & { refined?: RefinedPin };

export type PassengerPinsQuery =
  | { status: 'loading' }
  | { status: 'notFound' }
  | { status: 'error'; error: AppError; retrying: boolean }
  | { status: 'ready'; pins: ListedPin[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FAILED: PassengerPinsQuery = {
  status: 'error',
  error: { code: 'unknown', params: {} },
  retrying: false,
};

function pinsQuery(result: RpcResult<PassengerPin[]>): PassengerPinsQuery {
  if (result.error === null) return { status: 'ready', pins: result.data };
  if (result.error.code === 'not_found') return { status: 'notFound' };
  return { status: 'error', error: result.error, retrying: false };
}

async function refined(
  tripId: string,
  pins: PassengerPin[],
  read: AbortSignal,
): Promise<ListedPin[]> {
  const ids = pins.map((p) => p.id);
  if (ids.length === 0) return pins;
  const own = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => own.abort();
  read.addEventListener('abort', stop);
  try {
    const answer = await Promise.race([
      getPinRefine(getSupabase(), tripId, ids, own.signal),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => {
          own.abort();
          resolve(null);
        }, PIN_REFINE_TIMEOUT_MS);
      }),
    ]);
    if (answer === null || answer.error !== null || answer.data.mode !== 'refined') return pins;
    const found = new Map(answer.data.results.map((r) => [r.id.toLowerCase(), r]));
    const ranked: (ListedPin & { refined: RefinedPin })[] = [];
    const rest: ListedPin[] = [];
    pins.forEach((pin, index) => {
      const numbers = found.get(pin.id.toLowerCase());
      if (numbers !== undefined) ranked.push({ ...pin, refined: numbers });
      else if (index >= PIN_REFINE_MAX || pin.invited) rest.push(pin);
    });
    ranked.sort(
      (a, b) =>
        a.refined.detourS - b.refined.detourS || Math.abs(a.timeDeltaS) - Math.abs(b.timeDeltaS),
    );
    return [...ranked, ...rest];
  } catch {
    return pins;
  } finally {
    clearTimeout(timer);
    read.removeEventListener('abort', stop);
  }
}

export function usePassengerPins(tripId: string): {
  query: PassengerPinsQuery;
  refetch: () => void;
  markInvited: (pinId: string) => void;
  dropPin: (pinId: string) => void;
} {
  // The state names the trip it belongs to, so another trip's pins are never shown under this one.
  const [state, setState] = useState<{ tripId: string; query: PassengerPinsQuery } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!UUID.test(tripId)) return undefined;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PASSENGER_PINS_TIMEOUT_MS);
    void searchPassengerRequests(getSupabase(), tripId, controller.signal)
      .then(pinsQuery, (): PassengerPinsQuery => FAILED)
      .then(async (query): Promise<PassengerPinsQuery> => {
        if (!live || query.status !== 'ready') return query;
        return { ...query, pins: await refined(tripId, query.pins, controller.signal) };
      })
      .then((query) => {
        if (live) setState({ tripId, query });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tripId, attempt]);
  const refetch = useCallback(() => {
    setState((last) =>
      last !== null && last.query.status === 'error'
        ? { ...last, query: { ...last.query, retrying: true } }
        : last,
    );
    setAttempt((count) => count + 1);
  }, []);
  const markInvited = useCallback((pinId: string) => {
    setState((last) =>
      last?.query.status === 'ready'
        ? {
            ...last,
            query: {
              status: 'ready',
              pins: last.query.pins.map((p) => (p.id === pinId ? { ...p, invited: true } : p)),
            },
          }
        : last,
    );
  }, []);
  const dropPin = useCallback((pinId: string) => {
    setState((last) =>
      last?.query.status === 'ready'
        ? {
            ...last,
            query: { status: 'ready', pins: last.query.pins.filter((p) => p.id !== pinId) },
          }
        : last,
    );
  }, []);
  if (!UUID.test(tripId)) return { query: { status: 'notFound' }, refetch, markInvited, dropPin };
  return {
    query: state?.tripId === tripId ? state.query : { status: 'loading' },
    refetch,
    markInvited,
    dropPin,
  };
}
