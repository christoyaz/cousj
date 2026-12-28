// M29's two writes as hooks (B33 Z3; 05 M29 Writes): accept_ride_request with the shown quote's id and the
// late-risk answer, decline_ride_request. Under 05 §4.4's 10 s, one idempotency key per thing asked (the trip
// feature's useWrite: a retry of the same ask replays; a success or a new ask, such as a new quote, gets a new
// key). A tap while a write runs sends nothing (null). The client sends no price, fuel figure or stop (03 §4.5).
import { acceptRideRequest, declineRideRequest } from '@cousj/api-client';
import type { RideRequestDeclined } from '@cousj/schemas';
import { useCallback } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { appError, useWrite } from '../trip';

const UNKNOWN: AppError = { code: 'unknown', params: {} };
const failed = { ok: false, error: UNKNOWN } as const;

/** accept_ride_request's outcome: the booking, or why there is none (an outcome, not an error: 03 §1.3). */
export type AcceptResult =
  | { ok: true; outcome: 'accepted'; bookingId: string }
  | { ok: true; outcome: 'expired' | 'unavailable' | 'invite_stale' | 'insufficient_funds' }
  | { ok: false; error: AppError };
export type DeclineResult =
  { ok: true; status: RideRequestDeclined['status'] } | { ok: false; error: AppError };

export function useAnswerRequest(requestId: string): {
  accepting: boolean;
  declining: boolean;
  accept: (input: { routeQuoteId: string; ackLateRisk: boolean }) => Promise<AcceptResult | null>;
  decline: () => Promise<DeclineResult | null>;
} {
  const acceptWrite = useWrite();
  const declineWrite = useWrite();
  const { run: runAccept } = acceptWrite;
  const { run: runDecline } = declineWrite;
  const accept = useCallback(
    (input: { routeQuoteId: string; ackLateRisk: boolean }) =>
      runAccept(
        JSON.stringify([requestId, input.routeQuoteId, input.ackLateRisk]),
        async (clientRequestId, signal): Promise<AcceptResult> => {
          try {
            const result = await acceptRideRequest(
              getSupabase(),
              { requestId, ...input, clientRequestId },
              signal,
            );
            if (result.error !== null) return { ok: false, error: appError(result.error) };
            const { data } = result;
            return data.outcome === 'accepted'
              ? { ok: true, outcome: 'accepted', bookingId: data.bookingId }
              : { ok: true, outcome: data.outcome };
          } catch {
            return failed;
          }
        },
        (answer) => answer.ok,
      ),
    [runAccept, requestId],
  );
  const decline = useCallback(
    () =>
      runDecline(
        requestId,
        async (clientRequestId, signal): Promise<DeclineResult> => {
          try {
            const result = await declineRideRequest(
              getSupabase(),
              { requestId, clientRequestId },
              signal,
            );
            return result.error === null
              ? { ok: true, status: result.data.status }
              : { ok: false, error: appError(result.error) };
          } catch {
            return failed;
          }
        },
        (answer) => answer.ok,
      ),
    [runDecline, requestId],
  );
  return {
    accepting: acceptWrite.submitting,
    declining: declineWrite.submitting,
    accept,
    decline,
  };
}
