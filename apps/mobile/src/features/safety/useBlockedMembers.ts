// M63b's reads and writes (05 M63b; 03 `list_blocked_users`, `unblock_user`; B39): the members the caller has
// blocked, read when the page opens under 05 §4.4's 10 s (a call that hears nothing for 10 s is an error) and shown
// as the full name only; Unblock calls `unblock_user` for one member and drops that row once it went through (it
// restores nothing, 03: the cancelled trips stay cancelled). A refusal or a thrown call keeps the row and says
// `failed`; a call hears nothing for 10 s is `failed` too; a tap on a member already being unblocked sends nothing
// (null), while another member's Unblock stays usable. retry() reads again, the error
// showing as `retrying` until the new answer comes (07 ErrorState). Nothing the server said is shown or logged.
import { listBlockedUsers, unblockUser } from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
import type { BlockedMembersState } from './screens/BlockedMembersScreen';
import type { BlockedMember } from './types';

const READ_TIMEOUT_MS = 10_000;

/** How an Unblock ended: the member is unblocked, or nothing changed. */
export type UnblockOutcome = 'unblocked' | 'failed';

export function useBlockedMembers(): {
  state: BlockedMembersState;
  /** The members being unblocked, each until its call ends. */
  unblockingIds: readonly string[];
  unblock: (id: string) => Promise<UnblockOutcome | null>;
  retry: () => void;
} {
  const [state, setState] = useState<BlockedMembersState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [unblockingIds, setUnblockingIds] = useState<readonly string[]>([]);
  // Who is being unblocked, read at once by a second tap (state would still be the last render's).
  const busy = useRef(new Set<string>());
  const mounted = useRef(true);
  const calls = useRef(new Set<AbortController>());

  useEffect(() => {
    const read = new AbortController();
    const timer = setTimeout(() => read.abort(), READ_TIMEOUT_MS);
    let live = true;
    void listBlockedUsers(getSupabase(), read.signal)
      .then((result): BlockedMembersState =>
        result.error === null
          ? {
              status: 'ready',
              members: result.data.map((user): BlockedMember => ({
                id: user.userId,
                fullName: user.displayName,
              })),
            }
          : { status: 'error' },
      )
      .catch((): BlockedMembersState => ({ status: 'error' }))
      .then((next) => {
        if (live) setState(next);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      read.abort();
    };
  }, [attempt]);

  useEffect(() => {
    mounted.current = true;
    const running = calls.current;
    return () => {
      mounted.current = false;
      for (const call of running) call.abort();
    };
  }, []);

  const retry = useCallback(() => {
    setState((last) => (last.status === 'error' ? { status: 'error', retrying: true } : last));
    setAttempt((count) => count + 1);
  }, []);

  const unblock = useCallback(async (id: string): Promise<UnblockOutcome | null> => {
    if (busy.current.has(id)) return null;
    busy.current.add(id);
    setUnblockingIds((last) => [...last, id]);
    const call = new AbortController();
    calls.current.add(call);
    const timer = setTimeout(() => call.abort(), READ_TIMEOUT_MS);
    let outcome: UnblockOutcome;
    try {
      const result = await unblockUser(getSupabase(), id, call.signal);
      outcome = result.error === null ? 'unblocked' : 'failed';
    } catch {
      outcome = 'failed';
    }
    clearTimeout(timer);
    calls.current.delete(call);
    busy.current.delete(id);
    if (!mounted.current) return null;
    setUnblockingIds((last) => last.filter((other) => other !== id));
    if (outcome === 'unblocked') {
      setState((last) =>
        last.status === 'ready'
          ? { status: 'ready', members: last.members.filter((member) => member.id !== id) }
          : last,
      );
    }
    return outcome;
  }, []);

  return { state, unblockingIds, unblock, retry };
}
