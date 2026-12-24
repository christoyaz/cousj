// The Chats tab's data hook (B35 part 3b; 05 §2: a screen calls hooks from `queries.ts`, never `supabase`;
// 05 M14). useChats() reads list_conversations once per mount under 05 §4.4's 10 s (a call that hears
// nothing for 10 s is aborted and reads as `timeout`), in the server's order: open threads first, then
// newest first. retry() reads again; the error stays, `retrying`, until the new answer comes (07 ErrorState).
// A read still running when the screen goes is aborted and its answer dropped. The call and its parsing are
// @cousj/api-client's; a client that throws reads as the `unknown` error.
import { listConversations, type RpcResult } from '@cousj/api-client';
import type { Conversation } from '@cousj/schemas';
import { useCallback, useEffect, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { beginTabRead, publishTabCount } from '../../lib/tab-count-store';
import { unreadChatCount } from './chat-rows';

export const CHATS_READ_TIMEOUT_MS = 10_000;

export type ChatsQuery =
  | { status: 'loading' }
  | { status: 'error'; error: AppError; retrying: boolean }
  /** `stale`: a later read failed, so these are the earlier chats (05 §4.1 S-ERR, S0-70). */
  | { status: 'ready'; conversations: readonly Conversation[]; stale?: { retrying: boolean } };

// A call that rejected (a client set to throw): nothing it said is kept.
const FAILED: ChatsQuery = {
  status: 'error',
  error: { code: 'unknown', params: {} },
  retrying: false,
};

function chatsQuery(result: RpcResult<readonly Conversation[]>): ChatsQuery {
  return result.error === null
    ? { status: 'ready', conversations: result.data }
    : { status: 'error', error: result.error, retrying: false };
}

/**
 * The caller's chats, a way to read them again after an error (`retry`), and `refresh`, which reads again
 * without touching what is shown (a failed refresh keeps the list and marks it `stale`) (a tab stays mounted while the member is elsewhere, so M14 asks for it
 * whenever it comes back into focus: "a conversation appears the moment the booking is accepted", 05 M14).
 */
export function useChats(): { query: ChatsQuery; retry: () => void; refresh: () => void } {
  const [query, setQuery] = useState<ChatsQuery>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const ticket = beginTabRead();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CHATS_READ_TIMEOUT_MS);
    void listConversations(getSupabase(), controller.signal)
      .then(chatsQuery, (): ChatsQuery => FAILED)
      .then((next) => {
        if (live) {
          // The Chats badge (05 §3.3) follows the list the member sees; a failed read leaves it as it was.
          if (next.status === 'ready') {
            publishTabCount('chats', unreadChatCount(next.conversations), ticket);
          }
          setQuery((last) =>
            last.status === 'ready' && next.status === 'error'
              ? { ...last, stale: { retrying: false } }
              : next,
          );
        }
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setQuery((last) => {
      if (last.status === 'error') return { ...last, retrying: true };
      return last.status === 'ready' && last.stale !== undefined
        ? { ...last, stale: { retrying: true } }
        : last;
    });
    setAttempt((count) => count + 1);
  }, []);

  const refresh = useCallback(() => {
    setAttempt((count) => count + 1);
  }, []);

  return { query, retry, refresh };
}
