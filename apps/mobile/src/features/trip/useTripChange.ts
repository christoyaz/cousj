// M32's two calls as hooks (B36; 05 §2: a screen calls hooks, the hooks call the api-client; 05 M32).
// useTripChange reads get_last_trip_change for the seat while the page says the trip changed (`enabled`), and again
// when the trip's edit_seq moves (the driver edited once more) or on refetch; a null answer, which the page's
// "changed" flag makes a race (the change was acknowledged elsewhere), is an unknown fault. useKeepSeat sends
// acknowledge_trip_change with the edit_seq the passenger saw ("Keep my seat"), one idempotent write at a time.
// Each under 05 §4.4's 10 s; a page left aborts them and drops the answer.
import { acknowledgeTripChange, getLastTripChange, type TripChange } from '@cousj/api-client';
import { useCallback, useEffect, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { appError, useWrite } from './request-mutations';

const LIMIT_MS = 10_000;
const UNKNOWN: AppError = { code: 'unknown', params: {} };

export type ChangeQuery =
  | { status: 'loading' }
  | { status: 'error'; error: AppError }
  | { status: 'ready'; change: TripChange };

export function useTripChange(
  bookingId: string,
  editSeq: number,
  enabled: boolean,
): { query: ChangeQuery; refetch: () => void } {
  const [attempt, setAttempt] = useState(0);
  // An answer is kept with the read it belongs to, so another edit never shows the last one's rows.
  const read = `${bookingId}:${String(editSeq)}:${String(attempt)}`;
  const [state, setState] = useState<{ read: string; query: ChangeQuery } | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LIMIT_MS);
    void getLastTripChange(getSupabase(), bookingId, controller.signal)
      .then(
        (result): ChangeQuery => {
          if (result.error !== null) return { status: 'error', error: appError(result.error) };
          return result.data.change === null
            ? { status: 'error', error: UNKNOWN }
            : { status: 'ready', change: result.data.change };
        },
        (): ChangeQuery => ({ status: 'error', error: UNKNOWN }),
      )
      .then((query) => {
        if (live) setState({ read, query });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [bookingId, enabled, read]);
  const refetch = useCallback(() => setAttempt((count) => count + 1), []);
  return { query: state?.read === read ? state.query : { status: 'loading' }, refetch };
}

export type KeepSeatResult = { ok: true } | { ok: false; error: AppError };

/** "Keep my seat": the passenger has seen the trip up to `editSeq`. */
export function useKeepSeat(): {
  submitting: boolean;
  keep: (input: { bookingId: string; editSeq: number }) => Promise<KeepSeatResult | null>;
} {
  const { submitting, run } = useWrite();
  const keep = useCallback(
    (input: { bookingId: string; editSeq: number }) =>
      run(
        JSON.stringify([input.bookingId, input.editSeq]),
        async (_clientRequestId, signal): Promise<KeepSeatResult> => {
          try {
            const result = await acknowledgeTripChange(getSupabase(), input, signal);
            return result.error === null
              ? { ok: true }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      ),
    [run],
  );
  return { submitting, keep };
}
