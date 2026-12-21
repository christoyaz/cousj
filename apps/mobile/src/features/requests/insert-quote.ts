// The driver's insert quote for M29 (05 M29 Reads; 03 §4.3; B15 part 5b's trip-quote mode `insert`; B33). The
// hook asks once for the request it is given, under 05 §4.4's 10 s limit (the ask is then aborted, which the
// client answers as `timeout`). A quote belongs to its request: when the request changes, or the screen goes,
// the ask that runs is aborted and its answer ignored. retry() asks again after an error; requote() always asks
// again, for S-STALE (accept's route_changed or quote_expired); once the screen has gone neither asks. A quoter
// that throws is `unknown`. The quoter is a port: RequestAnswer passes @cousj/api-client's quoteInsert, the
// tests a fake. quotedDetail() writes the quote's numbers into what M29 shows.
import type { InsertQuote, InviteQuote, ReadError, RpcResult } from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import type { InviteOnMyRide, InviteToQuote, RequestOnMyTrip, RequestToQuote } from './types';

/** A quote port: asks for the quote of one request and answers the quote or the refusal. */
export type RequestQuoter<Q> = (requestId: string, signal: AbortSignal) => Promise<RpcResult<Q>>;
export type InsertQuoter = RequestQuoter<InsertQuote>;

/** What M29 needs of a passenger's invite quote (trip-quote's invite mode): its id and the pickup window. */
export type InviteQuoteView = Pick<InviteQuote, 'quoteId' | 'pickupWindow'>;
export type InviteQuoter = RequestQuoter<InviteQuoteView>;

export type RequestQuoteState<Q> =
  { status: 'loading' } | { status: 'ready'; quote: Q } | { status: 'error'; error: AppError };
export type InsertQuoteState = RequestQuoteState<InsertQuote>;

export const INSERT_QUOTE_LIMIT_MS = 10_000;

const LOADING = { status: 'loading' } as const;
const UNKNOWN: AppError = { code: 'unknown', params: {} };

/** The code and the detail's values; the hint and the HTTP status stay behind. */
const appError = ({ code, params }: ReadError): AppError => ({ code, params: { ...params } });

export function useInsertQuote(
  quoter: InsertQuoter,
  requestId: string,
): { state: InsertQuoteState; retry: () => void; requote: () => void } {
  return useRequestQuote(quoter, requestId);
}

/** The same ask for any quote port: the driver's insert quote, the passenger's invite quote. */
export function useRequestQuote<Q>(
  quoter: RequestQuoter<Q>,
  requestId: string,
): { state: RequestQuoteState<Q>; retry: () => void; requote: () => void } {
  // The state names the request it belongs to; another request's is never shown.
  const [held, setHeld] = useState<{ requestId: string; state: RequestQuoteState<Q> }>({
    requestId,
    state: LOADING,
  });
  const state: RequestQuoteState<Q> = held.requestId === requestId ? held.state : LOADING;
  const latest = useRef({ quoter, requestId });
  useEffect(() => {
    latest.current = { quoter, requestId };
  });
  /** The ask on its way; an answer whose controller is no longer this one is dropped. */
  const running = useRef<AbortController | null>(null);
  /** Off once the screen has gone: a late requote() then asks nothing (review round 1). */
  const mounted = useRef(false);

  const drop = useCallback(() => {
    running.current?.abort();
    running.current = null;
  }, []);

  const ask = useCallback(() => {
    drop();
    if (!mounted.current) return;
    const { quoter: quote, requestId: id } = latest.current;
    const controller = new AbortController();
    running.current = controller;
    const timer = setTimeout(() => controller.abort(), INSERT_QUOTE_LIMIT_MS);
    setHeld({ requestId: id, state: LOADING });
    void (async () => {
      let next: RequestQuoteState<Q>;
      try {
        const result = await quote(id, controller.signal);
        next =
          result.error === null
            ? { status: 'ready', quote: result.data }
            : { status: 'error', error: appError(result.error) };
      } catch {
        next = { status: 'error', error: UNKNOWN };
      } finally {
        clearTimeout(timer);
      }
      if (running.current !== controller) return;
      running.current = null;
      setHeld({ requestId: id, state: next });
    })();
  }, [drop]);

  useEffect(() => {
    mounted.current = true;
    ask();
    return () => {
      mounted.current = false;
      drop();
    };
  }, [requestId, ask, drop]);

  const retry = useCallback(() => {
    if (running.current === null) ask();
  }, [ask]);

  return { state, retry, requote: ask };
}

/**
 * M29's request with the quote's effect: the detour in whole minutes (30 s rounds up), and, when the stop
 * breaks the promise, the minutes after it rounded up, so a stop late by seconds is never "0 min" late. From
 * the campus there is no campus arrival and the screen writes no effect line: the new stop's time stands in.
 */
export function quotedDetail(request: RequestToQuote, quote: InsertQuote): RequestOnMyTrip {
  const lateByS = quote.lateByS ?? 0;
  return {
    ...request,
    extraMinutes: Math.round(quote.detourS / 60),
    campusEtaAt: quote.campusEtaAt ?? quote.newStopEtaAt,
    ...(quote.breaksPromise && lateByS > 0 ? { lateMinutes: Math.ceil(lateByS / 60) } : {}),
  };
}

/**
 * M29's invite with the passenger's quote: the pickup range, 4 minutes centred on the quoted stop time
 * (03 §3.7: no promised pickup exists before acceptance, so the centre is the quoted time).
 */
export function quotedInvite(invite: InviteToQuote, quote: InviteQuoteView): InviteOnMyRide {
  // From a campus there is no pickup (the screen says when the car leaves); the invite carries the departure.
  const { from, to } = quote.pickupWindow ?? {
    from: invite.trip.departureAt,
    to: invite.trip.departureAt,
  };
  return { ...invite, pickupFrom: from, pickupTo: to };
}
