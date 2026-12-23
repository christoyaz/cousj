// The restricted feature's read (05 §5 M09, §6.1): get_my_account_state(), through @cousj/api-client, which
// parses it with @cousj/schemas and turns a fault on the way into `network`, `timeout` or `edge_blocked`. The
// read gives up after 10 s, as the boot's do, and is aborted when the screen goes. `retry` reads again; while
// it runs, a failed read stays on screen with its Try again busy. `signOutHere` is the page's Sign out, so the
// screen never calls Supabase itself (05 §2's module rules).
import { getMyAccountState, type AccountState, type ReadError } from '@cousj/api-client';
import { useCallback, useEffect, useState } from 'react';
import { signOutOnThisPhone } from '../auth/sign-out-here';
import { getSupabase } from '../../lib/supabase';

/** The read's time limit: the boot's 10 s (05 §6.1). */
const READ_TIMEOUT_MS = 10_000;

/** A call that rejects rather than resolving (a client set to throw) reads as an unknown error. */
const THREW: ReadError = { code: 'unknown', params: {}, hint: null };

export type AccountStateRead =
  | { kind: 'loading' }
  | { kind: 'error'; error: ReadError; retrying: boolean }
  | { kind: 'data'; data: AccountState };

export function useAccountState(): { read: AccountStateRead; retry: () => void } {
  const [read, setRead] = useState<AccountStateRead>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
    void getMyAccountState(getSupabase(), controller.signal)
      .then(
        ({ data, error }): AccountStateRead =>
          data === null ? { kind: 'error', error, retrying: false } : { kind: 'data', data },
        (): AccountStateRead => ({ kind: 'error', error: THREW, retrying: false }),
      )
      .then((next) => {
        if (current) setRead(next);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      current = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setRead((previous) =>
      previous.kind === 'error' ? { ...previous, retrying: true } : { kind: 'loading' },
    );
    setAttempt((n) => n + 1);
  }, []);
  return { read, retry };
}

/**
 * 05 §6.1's Sign out on this phone: sharing ended, the push token's unregister, then the local sign-out and the
 * stored session's removal, whatever the network says (features/auth/sign-out-here.ts). It settles even when a call fails, so the
 * page can still go to the index.
 */
export async function signOutHere(): Promise<void> {
  await signOutOnThisPhone();
}
