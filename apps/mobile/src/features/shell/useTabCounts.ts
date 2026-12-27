// The tab bar's counts (05 §3.3, S0-62; B25): Requests = requests and invites to answer, Chats = conversations
// with unread messages. They come from reads the two tabs already make (list_ride_requests' To answer box and
// list_conversations), so there is no new server call: the shell reads both once the member is in and again each
// time the app returns to the foreground or a notification comes in, and the tabs publish theirs through lib/tab-count-store whenever they
// read, so a badge falls the moment its tab is answered. A read that fails keeps the count shown (none, if
// there was none: nothing is guessed). Trips has no count read yet (05 §3.3's "occurrences that need a
// decision" has no RPC), so it stays 0 until one exists. The member going out forgets every count.
import { listConversations, listRideRequests } from '@cousj/api-client';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useNotificationTick } from '../../lib/notification-signal';
import { getSupabase } from '../../lib/supabase';
import {
  beginTabRead,
  publishTabCount,
  resetTabCounts,
  useStoredTabCounts,
} from '../../lib/tab-count-store';
import { unreadChatCount } from '../chat/chat-rows';
import { readGroupChats, unreadGroupCount } from '../chat/group-queries';
import { toAnswerCount } from '../requests/requests-queries';
import type { TabCounts } from '../../ui';

export const TAB_COUNTS_TIMEOUT_MS = 10_000;

/** One read of both counts, aborted at `signal`; each count is published only when its read answered. */
async function readCounts(signal: AbortSignal, live: () => boolean): Promise<void> {
  const client = getSupabase();
  const ticket = beginTabRead();
  // The groups' count takes a flag read first, so it is published by itself and holds no other badge back.
  const groups = readGroupChats(signal)
    .then((next) => {
      if (live() && next !== null) publishTabCount('groupChats', unreadGroupCount(next), ticket);
    })
    // Handled here: it is awaited only after the other two reads.
    .catch(() => undefined);
  const [requests, chats] = await Promise.allSettled([
    listRideRequests(client, 'to_answer', signal),
    listConversations(client, signal),
  ]);
  if (!live()) return;
  if (requests.status === 'fulfilled' && requests.value.error === null) {
    publishTabCount('requests', toAnswerCount(requests.value.data), ticket);
  }
  if (chats.status === 'fulfilled' && chats.value.error === null) {
    publishTabCount('chats', unreadChatCount(chats.value.data), ticket);
  }
  // The time limit's timer is cleared only once this read is over too.
  await groups;
}

export function useTabCounts({ active }: { active: boolean }): TabCounts {
  // A new notification may change either count (05 §8).
  const tick = useNotificationTick();
  useEffect(() => {
    if (!active) {
      resetTabCounts();
      return undefined;
    }
    let live = true;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      controller?.abort();
      clearTimeout(timer);
      const own = new AbortController();
      controller = own;
      timer = setTimeout(() => own.abort(), TAB_COUNTS_TIMEOUT_MS);
      void readCounts(own.signal, () => live && controller === own)
        .catch(() => undefined)
        .finally(() => {
          if (controller === own) clearTimeout(timer);
        });
    };
    read();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') read();
    });
    return () => {
      live = false;
      controller?.abort();
      clearTimeout(timer);
      subscription.remove();
    };
  }, [active, tick]);
  return useStoredTabCounts();
}
