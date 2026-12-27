// The trip groups of the Chats tab (B92; 05 M14, M71), read beside the 1:1 threads and only while
// features.group_chat is on: with it off, or unreadable, no group RPC is called and nothing is drawn.
import { getFeatureFlag, listGroupConversations } from '@cousj/api-client';
import type { GroupConversation } from '@cousj/schemas';
import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
import { beginTabRead, publishTabCount } from '../../lib/tab-count-store';
import { CHATS_READ_TIMEOUT_MS } from './queries';

/** The caller's groups; none with the flag off; null when a read failed. */
export async function readGroupChats(
  signal: AbortSignal,
): Promise<readonly GroupConversation[] | null> {
  const flag = await getFeatureFlag(getSupabase(), 'group_chat', signal);
  if (flag.error !== null) return null;
  if (!flag.data) return [];
  return (await listGroupConversations(getSupabase(), signal)).data;
}

export const unreadGroupCount = (groups: readonly GroupConversation[]): number =>
  groups.filter((group) => group.unreadCount > 0).length;

const NONE: readonly GroupConversation[] = [];

/** The groups last read (a failed read keeps them) and a way to read them again. */
export function useGroupChats(): {
  groups: readonly GroupConversation[];
  refresh: () => void;
} {
  const [groups, setGroups] = useState(NONE);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const ticket = beginTabRead();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CHATS_READ_TIMEOUT_MS);
    void readGroupChats(controller.signal)
      .then((next) => {
        if (!live || next === null) return;
        publishTabCount('groupChats', unreadGroupCount(next), ticket);
        setGroups(next);
      })
      .catch(() => undefined)
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);
  const refresh = useCallback(() => setAttempt((count) => count + 1), []);
  return { groups, refresh };
}
