// The shared upcoming trips a block would cancel, for M63's sheet (05 M63; 03 `get_block_effects`; B39). Read
// once when the sheet opens, under 05 §4.4's 10 s (a call that hears nothing for 10 s is `timeout`); a read left
// behind (another id, the screen gone) is aborted and its answer dropped. `not_found`, the server's answer for a
// member the caller may not block or an unknown id, is its own state, so the route shows M68 and never says
// "blocked"; an id that is no uuid makes no call. retry() reads again; the error stays, `retrying`, until the new
// answer comes (07 ErrorState).
import { getBlockEffects, type BlockEffect, type RpcResult } from '@cousj/api-client';
import { useCallback, useEffect, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';

const READ_TIMEOUT_MS = 10_000;
// The shape of a member id; anything else never reaches the server.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type BlockEffectsQuery =
  | { status: 'loading' }
  | { status: 'notFound' }
  | { status: 'error'; error: AppError; retrying: boolean }
  | { status: 'ready'; effects: readonly BlockEffect[] };

// A call that rejected: nothing it said is kept.
const FAILED: BlockEffectsQuery = {
  status: 'error',
  error: { code: 'unknown', params: {} },
  retrying: false,
};

function toQuery(result: RpcResult<BlockEffect[]>): BlockEffectsQuery {
  if (result.error === null) return { status: 'ready', effects: result.data };
  if (result.error.code === 'not_found') return { status: 'notFound' };
  return { status: 'error', error: result.error, retrying: false };
}

/** The shared future trips blocking `userId` would end, and a way to read them again. */
export function useBlockEffects(userId: string): { query: BlockEffectsQuery; retry: () => void } {
  // The state names the id it belongs to, so another member's answer is never shown under this one.
  const [state, setState] = useState<{ userId: string; query: BlockEffectsQuery } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!UUID.test(userId)) return undefined;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
    void getBlockEffects(getSupabase(), userId, controller.signal)
      .then(toQuery, (): BlockEffectsQuery => FAILED)
      .then((query) => {
        if (live) setState({ userId, query });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [userId, attempt]);
  const retry = useCallback(() => {
    setState((last) =>
      last?.query.status === 'error' ? { ...last, query: { ...last.query, retrying: true } } : last,
    );
    setAttempt((count) => count + 1);
  }, []);
  if (!UUID.test(userId)) return { query: { status: 'notFound' }, retry };
  return { query: state?.userId === userId ? state.query : { status: 'loading' }, retry };
}
