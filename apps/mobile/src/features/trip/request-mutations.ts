// The request writes as hooks (B31; 05 §2: a screen calls hooks, the hooks call the api-client; 05 M26, M27).
// useRequestSeat sends create_ride_request (M27's "Request a seat"), useWithdrawRequest withdraw_ride_request (M26's
// "Withdraw request"), each under 05 §4.4's 10 s. Each keeps one idempotency key per action (03 §4.5): it is made at
// the first send and kept after an error while the same thing is asked again, so a retry of a request that did reach
// the server returns that request instead of a second one; a success, or a retry that asks something else (an edited
// note: the server would refuse the old key with idempotency_key_reused), starts a new key. A tap while a write runs
// sends nothing (null), and a page left while a write runs aborts it and drops its answer (null). The pin and the
// note are personal data: sent, kept in memory beside the key, never logged.
import { createRideRequest, withdrawRideRequest } from '@cousj/api-client';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';

const LIMIT_MS = 10_000;
const UNKNOWN: AppError = { code: 'unknown', params: {} };

export type RequestSeatResult = { ok: true; requestId: string } | { ok: false; error: AppError };
export type WithdrawResult =
  { ok: true; status: 'withdrawn' | 'expired' } | { ok: false; error: AppError };

/** One write at a time per hook, under the time limit, aborted when the page goes (B36's writes use it too). */
export function useWrite() {
  const [submitting, setSubmitting] = useState(false);
  const mounted = useRef(true);
  const pending = useRef(new Set<AbortController>());
  /** The key, and what it was made for. */
  const key = useRef<{ id: string; asked: string } | null>(null);
  const busy = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const controllers = pending.current;
    return () => {
      mounted.current = false;
      for (const controller of controllers) controller.abort();
    };
  }, []);
  const run = useCallback(
    async <T>(
      asked: string,
      call: (clientRequestId: string, signal: AbortSignal) => Promise<T>,
      done: (answer: T) => boolean,
    ): Promise<T | null> => {
      if (busy.current) return null;
      busy.current = true;
      setSubmitting(true);
      if (key.current?.asked !== asked) key.current = { id: randomUUID(), asked };
      const clientRequestId = key.current.id;
      const controller = new AbortController();
      pending.current.add(controller);
      const timer = setTimeout(() => controller.abort(), LIMIT_MS);
      try {
        const answer = await call(clientRequestId, controller.signal);
        if (!mounted.current) return null;
        if (done(answer)) key.current = null;
        return answer;
      } finally {
        clearTimeout(timer);
        pending.current.delete(controller);
        busy.current = false;
        if (mounted.current) setSubmitting(false);
      }
    },
    [],
  );
  return { submitting, run };
}

/** The error's code and values, without the server's hint. */
export const appError = ({ code, params }: AppError): AppError => ({ code, params: params ?? {} });

/** M27: asks for a seat on the trip with the passenger's point and the note (trimmed; empty sends none). */
export function useRequestSeat(): {
  submitting: boolean;
  request: (input: {
    tripId: string;
    pickup: { label: string; lat: number; lng: number };
    note: string;
    weekly?: boolean;
    expectedPriceMinor?: number;
  }) => Promise<RequestSeatResult | null>;
} {
  const { submitting, run } = useWrite();
  const request = useCallback(
    (input: {
      tripId: string;
      pickup: { label: string; lat: number; lng: number };
      note: string;
      weekly?: boolean;
      expectedPriceMinor?: number;
    }) =>
      run(
        JSON.stringify([
          input.tripId,
          input.pickup,
          input.note.trim(),
          input.weekly === true,
          input.expectedPriceMinor,
        ]),
        async (clientRequestId, signal): Promise<RequestSeatResult> => {
          try {
            const result = await createRideRequest(
              getSupabase(),
              { ...input, note: input.note.trim(), clientRequestId },
              signal,
            );
            return result.error === null
              ? { ok: true, requestId: result.data.requestId }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      ),
    [run],
  );
  return { submitting, request };
}

/** M26: takes the caller's pending request back; `expired` when its expiry closed it first (#202). */
export function useWithdrawRequest(): {
  submitting: boolean;
  withdraw: (requestId: string) => Promise<WithdrawResult | null>;
} {
  const { submitting, run } = useWrite();
  const withdraw = useCallback(
    (requestId: string) =>
      run(
        requestId,
        async (clientRequestId, signal): Promise<WithdrawResult> => {
          try {
            const result = await withdrawRideRequest(
              getSupabase(),
              { requestId, clientRequestId },
              signal,
            );
            return result.error === null
              ? { ok: true, status: result.data.status }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      ),
    [run],
  );
  return { submitting, withdraw };
}
