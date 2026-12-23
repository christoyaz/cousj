// M41's take-back as hooks (B38; 05 §2): `useTripContests` reads the trip's open and withdrawn contests the member may see (the
// dispute id the withdrawal needs: get_trip_wrap_up carries none), `useWithdrawContest` sends withdraw_contest under
// 05 §4.4's 10 s. A read that fails is no list: no withdrawal is offered and nothing else changes. A tap while the
// write runs sends nothing (null), and a page left while it runs aborts it. Nothing here is logged or kept.
import { getTripContests, withdrawContest } from '@cousj/api-client';
import type { TripContest } from '@cousj/schemas';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { appError } from './request-mutations';

const READ_TIMEOUT_MS = 10_000;
const UNKNOWN: AppError = { code: 'unknown', params: {} };

/**
 * The trip's open and withdrawn contests, read when `enabled` and again whenever `reread` changes (the wrap-up was read again). The
 * list names the trip it belongs to, so another trip's is never used.
 */
export function useTripContests(
  tripId: string,
  enabled: boolean,
  reread: unknown,
): readonly TripContest[] {
  const [state, setState] = useState<{ tripId: string; contests: readonly TripContest[] } | null>(
    null,
  );
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
    void (async () => {
      try {
        const answer = await getTripContests(getSupabase(), tripId, controller.signal);
        // A read that fails keeps the last list of this trip (the wrap-up does the same): nothing is taken away.
        if (live) {
          setState((was) =>
            answer.error === null
              ? { tripId, contests: answer.data }
              : was?.tripId === tripId
                ? was
                : { tripId, contests: [] },
          );
        }
      } catch {
        if (live) setState((was) => (was?.tripId === tripId ? was : { tripId, contests: [] }));
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tripId, enabled, reread]);
  return state?.tripId === tripId && enabled ? state.contests : NONE;
}

const NONE: readonly TripContest[] = [];

export type WithdrawResult = { ok: true } | { ok: false; error: AppError };

export function useWithdrawContest(): {
  withdrawing: boolean;
  withdraw: (disputeId: string) => Promise<WithdrawResult | null>;
} {
  const [withdrawing, setWithdrawing] = useState(false);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  const withdraw = useCallback(async (disputeId: string): Promise<WithdrawResult | null> => {
    if (running.current !== null) return null;
    const controller = new AbortController();
    running.current = controller;
    setWithdrawing(true);
    const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
    try {
      const answer = await withdrawContest(getSupabase(), disputeId, controller.signal);
      return answer.error === null ? { ok: true } : { ok: false, error: appError(answer.error) };
    } catch {
      return { ok: false, error: UNKNOWN };
    } finally {
      clearTimeout(timer);
      running.current = null;
      setWithdrawing(false);
    }
  }, []);
  return { withdrawing, withdraw };
}
