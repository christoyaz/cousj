// A trip group's thread for useConversation (B92; 05 M71): the group's own calls, the conversation: topic named
// by the group's topic_key, which each page brings, and the member's user: topic, where roster_changed says the
// key changed (someone left): the page is read again and the new topic joined in the old one's place.
import {
  listGroupMessages,
  markGroupRead,
  sendGroupMessage,
  subscribeConversation,
  subscribeGroupRoster,
  type ConversationTopicHandlers,
} from '@cousj/api-client';
import type { GroupConversation } from '@cousj/schemas';
import { getSupabase } from '../../lib/supabase';
import type { ThreadSource } from './thread-source';

export interface GroupSource extends ThreadSource<GroupConversation> {
  /** Reads what is newer and the header again (on a new notification or a return to the screen). */
  reread(): void;
}

/** One per screen: it holds the topic the screen is in. */
export function groupSource(): GroupSource {
  let key: string | undefined;
  let watching: ConversationTopicHandlers | null = null;
  let topic: { unsubscribe(): void } | null = null;
  const join = () => {
    if (watching === null || key === undefined) return;
    topic = subscribeConversation(getSupabase(), key, watching);
  };
  return {
    async list(id, query, signal) {
      const result = await listGroupMessages(getSupabase(), id, query, signal);
      // An older page answered late may still name the topic from before someone left.
      const next = query.before === undefined ? result.data?.conversation.topicKey : undefined;
      if (next !== undefined && next !== key) {
        const rotated = key !== undefined;
        key = next;
        if (watching !== null) {
          topic?.unsubscribe();
          // The new topic's join then reads what came in between.
          if (rotated) watching.onStatus('lost');
          join();
        }
      }
      return result;
    },
    // Removed from the group (not_found), or features.group_chat went off (not_available). mark_group_read's
    // not_found of last_message_id is about the message only.
    gone: (error) => {
      const params = error.params as Record<string, unknown>;
      return (
        (error.code === 'not_found' && params['field'] !== 'last_message_id') ||
        (error.code === 'invalid_input' &&
          params['field'] === 'conversation_id' &&
          params['rule'] === 'not_available')
      );
    },
    reread: () => watching?.onMessageCreated(0),
    send: (id, content, clientMsgId, signal) =>
      sendGroupMessage(getSupabase(), id, content, clientMsgId, signal),
    markRead: (id, messageId, signal) => markGroupRead(getSupabase(), id, messageId, signal),
    subscribe(id, handlers) {
      let live = true;
      let roster: { unsubscribe(): void } | null = null;
      watching = handlers;
      join();
      void getSupabase()
        .auth.getSession()
        .then(({ data }) => {
          const userId = data.session?.user.id;
          if (!live || userId === undefined) return;
          // Either means "read again": the hook asks for what is newer, and the page brings the key.
          roster = subscribeGroupRoster(getSupabase(), userId, {
            onRoster: (changed) => {
              if (changed === id) handlers.onMessageCreated(0);
            },
            onJoined: () => handlers.onMessageCreated(0),
          });
        })
        .catch(() => undefined);
      return {
        unsubscribe() {
          live = false;
          roster?.unsubscribe();
          if (watching !== handlers) return;
          watching = null;
          topic?.unsubscribe();
          topic = null;
        },
      };
    },
  };
}
