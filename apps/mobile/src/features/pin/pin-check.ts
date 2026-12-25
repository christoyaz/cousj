// M17's point check (05 M17; 03 §4.3; B27 part 2a, trip-quote's mode `pin`): once the request is known, it is asked
// for after 400 ms of quiet, under 05 §4.4's 10 s limit (the ask is then aborted: the client answers `timeout`).
// When the pin moves or the screen goes, the waiting or running ask is dropped (aborted) and its answer ignored; an
// answer or a refusal is held only for the point it was asked for. A quoter that throws is `unknown`. The quoter is
// a port: the route passes `quotePin`, the tests a fake. The point is personal data: state only, never logged.
import type { PinQuote, RpcResult } from '@cousj/api-client';
import { useEffect, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import type { PinPurpose } from '../../lib/pin-result';

export const PIN_CHECK_DEBOUNCE_MS = 400;
export const PIN_CHECK_LIMIT_MS = 10_000;

export interface PinCheckRequest {
  campusId: string;
  direction: 'to_campus' | 'from_campus';
  /** The server checks a home point as a pickup (PinPickerRoute). */
  purpose: Exclude<PinPurpose, 'home'>;
  point: { lat: number; lng: number };
}

export type PinQuoter = (
  request: PinCheckRequest,
  signal: AbortSignal,
) => Promise<RpcResult<PinQuote>>;

export type PinCheckState =
  | { status: 'idle' }
  | { status: 'checking' }
  /** `point` is the pin's own point, to 5 decimals: what stands in for the road point when there is none. */
  | { status: 'ready'; quote: PinQuote; point: { lat: number; lng: number } }
  | { status: 'error'; error: AppError };

const IDLE: PinCheckState = { status: 'idle' };
const CHECKING: PinCheckState = { status: 'checking' };
const UNKNOWN: AppError = { code: 'unknown', params: {} };

const RETRYABLE: readonly AppError['code'][] = [
  'network',
  'timeout',
  'unknown',
  'edge_blocked',
  'rate_limited',
];

/** A failure worth asking again (the network, the limit, a throw, a blocked edge): never a refusal of the point itself. */
export function isRetryable(error: AppError): boolean {
  return RETRYABLE.includes(error.code);
}

// The server's own precision (about 1 m).
const round5 = (n: number): number => Math.round(n * 1e5) / 1e5;

function keyOf(request: PinCheckRequest | null, attempt: number): string | null {
  if (request === null) return null;
  const { campusId, direction, purpose, point } = request;
  return [campusId, direction, purpose, round5(point.lat), round5(point.lng), attempt].join('|');
}

/** `attempt` goes up by one for "Try again": the same point is then asked for anew. */
export function usePinCheck(
  quoter: PinQuoter,
  request: PinCheckRequest | null,
  attempt = 0,
): PinCheckState {
  // The state names the request it belongs to; another request's is never shown.
  const [held, setHeld] = useState<{ key: string | null; state: PinCheckState }>({
    key: null,
    state: IDLE,
  });
  const key = keyOf(request, attempt);
  const latest = useRef({ request, quoter });
  useEffect(() => {
    latest.current = { request, quoter };
  });

  useEffect(() => {
    if (key === null) return undefined;
    let live = true;
    const controller = new AbortController();
    let limit: ReturnType<typeof setTimeout> | null = null;
    const wait = setTimeout(() => {
      const { request: current, quoter: quote } = latest.current;
      if (current === null) return;
      const point = { lat: round5(current.point.lat), lng: round5(current.point.lng) };
      limit = setTimeout(() => controller.abort(), PIN_CHECK_LIMIT_MS);
      void (async (): Promise<PinCheckState> => {
        try {
          const result = await quote({ ...current, point }, controller.signal);
          return result.error === null
            ? { status: 'ready', quote: result.data, point }
            : { status: 'error', error: result.error };
        } catch {
          return { status: 'error', error: UNKNOWN };
        }
      })().then((state) => {
        if (limit !== null) clearTimeout(limit);
        if (live) setHeld({ key, state });
      });
    }, PIN_CHECK_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(wait);
      if (limit !== null) clearTimeout(limit);
      controller.abort();
    };
  }, [key]);

  if (key === null) return IDLE;
  return held.key === key ? held.state : CHECKING;
}
