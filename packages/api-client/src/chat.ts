// The chat's calls (B35; 03 §4.8; 05 M14, M42, §8): list_conversations for the Chats tab; list_messages for a
// page of one thread (newest, `before` older, `after` newer: the fetch that follows a message.created);
// mark_conversation_read for the caller's marker; send_message with the app's client_msg_id, so a retry stores one
// row. Each answer is parsed with @cousj/schemas and settled as the first run's reads settle theirs
// (first-run-reads.ts): the parsed answer, the server's parsed error (invalid_input, not_found, account_inactive,
// rate_limited; 03 §1.3) or a fault on the way, never both; a malformed answer is `unknown`. The caller owns the
// time limit and passes its abort signal.
//
// subscribeConversation joins the thread's private conversation: topic (02 §7.2; the server lets only its two
// members in, 08 §6.8) and hands on the id of each message.created whose payload parses, nothing else: the event
// never carries text, and the app reads the message with listMessages `after`. The id must be a UUID, so no other
// topic can be named through it.
import {
  parseConversationRead,
  parseConversations,
  parseGroupConversations,
  parseGroupMessagePage,
  parseMessageCreated,
  parseMessagePage,
  parseSentMessage,
  type Conversation,
  type ConversationRead,
  type GroupConversation,
  type GroupMessagePage,
  type MessagePage,
  type QuickReplyCode,
  type SentMessage,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** The part of a client listConversations uses; a SupabaseClient typed with the generated Database has it. */
export interface ConversationListClient {
  rpc(name: 'list_conversations'): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client listMessages uses; a SupabaseClient typed with the generated Database has it. */
export interface MessageListClient {
  rpc(
    name: 'list_messages',
    args: { p_conversation_id: string; p_before?: number; p_after?: number; p_limit?: number },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client markConversationRead uses; a SupabaseClient typed with the generated Database has it. */
export interface ConversationReadClient {
  rpc(
    name: 'mark_conversation_read',
    args: { p_conversation_id: string; p_last_message_id: number },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client sendMessage uses; a SupabaseClient typed with the generated Database has it. */
export interface SendMessageClient {
  rpc(
    name: 'send_message',
    args: {
      p_conversation_id: string;
      p_body?: string;
      p_quick_reply?: string;
      p_client_msg_id?: string;
    },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** Which page: none for the newest; `before` the oldest id held; `after` the newest id held. `limit` 1 to 100. */
export type MessagePageQuery =
  | { before?: number; after?: never; limit?: number }
  | { after?: number; before?: never; limit?: number };

/** What a message holds: a body, or one of the quick replies of 05 §13.4. */
export type MessageContent =
  { body: string; quickReply?: never } | { quickReply: QuickReplyCode; body?: never };

/** The caller's threads, open first, then newest first. */
export async function listConversations(
  client: ConversationListClient,
  signal: AbortSignal,
): Promise<RpcResult<readonly Conversation[]>> {
  return settle(
    await client.rpc('list_conversations').abortSignal(signal),
    signal,
    parseConversations,
  );
}

/**
 * One page of a thread, newest first, under its header; not_found for a thread that is not the caller's. A
 * header that names another thread is `unknown`.
 */
export async function listMessages(
  client: MessageListClient,
  conversationId: string,
  { before, after, limit }: MessagePageQuery,
  signal: AbortSignal,
): Promise<RpcResult<MessagePage>> {
  // Only the arguments given are sent, so the server's defaults apply to the others.
  const args = {
    p_conversation_id: conversationId,
    ...(before === undefined ? {} : { p_before: before }),
    ...(after === undefined ? {} : { p_after: after }),
    ...(limit === undefined ? {} : { p_limit: limit }),
  };
  return settle(await client.rpc('list_messages', args).abortSignal(signal), signal, (data) => {
    const page = parseMessagePage(data);
    return page?.conversation.id === conversationId ? page : null;
  });
}

/** Moves the caller's read marker up to `lastMessageId` (never back). */
export async function markConversationRead(
  client: ConversationReadClient,
  conversationId: string,
  lastMessageId: number,
  signal: AbortSignal,
): Promise<RpcResult<ConversationRead>> {
  const args = { p_conversation_id: conversationId, p_last_message_id: lastMessageId };
  return settle(
    await client.rpc('mark_conversation_read', args).abortSignal(signal),
    signal,
    parseConversationRead,
  );
}

/**
 * Sends a body or a quick reply under `clientMsgId` (a UUID the app makes once per message and keeps for its
 * retries): the same id twice stores one message and returns it.
 */
export async function sendMessage(
  client: SendMessageClient,
  conversationId: string,
  content: MessageContent,
  clientMsgId: string,
  signal: AbortSignal,
): Promise<RpcResult<SentMessage>> {
  const args = {
    p_conversation_id: conversationId,
    ...(content.quickReply === undefined
      ? { p_body: content.body }
      : { p_quick_reply: content.quickReply }),
    p_client_msg_id: clientMsgId,
  };
  return settle(
    await client.rpc('send_message', args).abortSignal(signal),
    signal,
    parseSentMessage,
  );
}

// The trip group chat (B92; 05 M71): the same calls under their own names. subscribeConversation takes the
// group's topic_key as its id.
export interface GroupListClient {
  rpc(name: 'list_group_conversations'): { abortSignal(signal: AbortSignal): Pending };
}

export interface GroupPageClient {
  rpc(
    name: 'list_group_messages',
    args: { p_conversation_id: string; p_before?: number; p_after?: number; p_limit?: number },
  ): { abortSignal(signal: AbortSignal): Pending };
}

export interface GroupReadClient {
  rpc(
    name: 'mark_group_read',
    args: { p_conversation_id: string; p_last_message_id: number },
  ): { abortSignal(signal: AbortSignal): Pending };
}

export interface GroupSendClient {
  rpc(
    name: 'send_message_to_group',
    args: {
      p_conversation_id: string;
      p_body?: string;
      p_quick_reply?: string;
      p_client_msg_id?: string;
    },
  ): { abortSignal(signal: AbortSignal): Pending };
}

export async function listGroupConversations(
  client: GroupListClient,
  signal: AbortSignal,
): Promise<RpcResult<readonly GroupConversation[]>> {
  return settle(
    await client.rpc('list_group_conversations').abortSignal(signal),
    signal,
    parseGroupConversations,
  );
}

export async function listGroupMessages(
  client: GroupPageClient,
  conversationId: string,
  { before, after, limit }: MessagePageQuery,
  signal: AbortSignal,
): Promise<RpcResult<GroupMessagePage>> {
  const args = {
    p_conversation_id: conversationId,
    ...(before === undefined ? {} : { p_before: before }),
    ...(after === undefined ? {} : { p_after: after }),
    ...(limit === undefined ? {} : { p_limit: limit }),
  };
  return settle(
    await client.rpc('list_group_messages', args).abortSignal(signal),
    signal,
    (data) => {
      const page = parseGroupMessagePage(data);
      return page?.conversation.id === conversationId ? page : null;
    },
  );
}

export async function markGroupRead(
  client: GroupReadClient,
  conversationId: string,
  lastMessageId: number,
  signal: AbortSignal,
): Promise<RpcResult<ConversationRead>> {
  const args = { p_conversation_id: conversationId, p_last_message_id: lastMessageId };
  return settle(
    await client.rpc('mark_group_read', args).abortSignal(signal),
    signal,
    parseConversationRead,
  );
}

export async function sendGroupMessage(
  client: GroupSendClient,
  conversationId: string,
  content: MessageContent,
  clientMsgId: string,
  signal: AbortSignal,
): Promise<RpcResult<SentMessage>> {
  const args = {
    p_conversation_id: conversationId,
    ...(content.quickReply === undefined
      ? { p_body: content.body }
      : { p_quick_reply: content.quickReply }),
    p_client_msg_id: clientMsgId,
  };
  return settle(
    await client.rpc('send_message_to_group', args).abortSignal(signal),
    signal,
    parseSentMessage,
  );
}

/** The part of a realtime-js channel subscribeConversation uses. */
export interface ConversationChannel {
  on(
    type: 'broadcast',
    filter: { event: string },
    callback: (message: { event: string; payload: unknown }) => void,
  ): ConversationChannel;
  subscribe(callback: (status: string, error?: Error) => void): unknown;
}

/** The part of a client subscribeConversation uses; a SupabaseClient has it. */
export interface ConversationTopicClient {
  channel(topic: string, options: { config: { private: true } }): ConversationChannel;
  removeChannel(channel: ConversationChannel): Promise<unknown>;
}

export interface ConversationTopicHandlers {
  /** A new message of the thread: read it with listMessages `after` the newest id held. */
  onMessageCreated(messageId: number): void;
  /**
   * `joined` once the server let the caller in (again); `lost` on an error, a time-out or a close, after which
   * realtime-js tries again. After a `lost`, the next `joined` should read what came in between.
   */
  onStatus(status: 'joined' | 'lost'): void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The removals still running, per client and topic. realtime-js hands back the channel it still holds for a topic
// (RealtimeClient.channel), and removeChannel closes it only once its leave is answered, so a thread opened again
// before that (a remount, StrictMode's second mount, leaving and coming back) would get the closing channel and
// lose its live messages without a word (review round 1, F1). A new join waits for the old removal.
const removing = new WeakMap<ConversationTopicClient, Map<string, Promise<unknown>>>();

/**
 * Joins the thread's conversation: topic; null, joining nothing, when `conversationId` is not a UUID. One
 * subscriber per thread at a time: a second one of the same thread, both live, would share one channel. A client
 * that throws while joining reads as `lost`.
 */
export function subscribeConversation(
  client: ConversationTopicClient,
  conversationId: string,
  handlers: ConversationTopicHandlers,
): { unsubscribe(): void } | null {
  if (!UUID.test(conversationId)) return null;
  const topic = `conversation:${conversationId}`;
  let pending = removing.get(client);
  if (pending === undefined) {
    pending = new Map();
    removing.set(client, pending);
  }
  const removals = pending;
  let live = true;
  let channel: ConversationChannel | undefined;

  const join = () => {
    if (!live) return;
    try {
      channel = client.channel(topic, { config: { private: true } });
      channel.on('broadcast', { event: 'message.created' }, ({ event, payload }) => {
        if (!live || event !== 'message.created') return;
        const created = parseMessageCreated(payload);
        if (created !== null) handlers.onMessageCreated(created.messageId);
      });
      channel.subscribe((status) => {
        if (!live) return;
        if (status === 'SUBSCRIBED') handlers.onStatus('joined');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          handlers.onStatus('lost');
        }
      });
    } catch {
      handlers.onStatus('lost');
    }
  };

  const before = removals.get(topic);
  if (before === undefined) join();
  else void before.then(join);

  return {
    unsubscribe() {
      if (!live) return;
      live = false;
      const held = channel;
      if (held === undefined) return;
      const removal = Promise.resolve()
        .then(() => client.removeChannel(held))
        .catch(() => undefined);
      removals.set(topic, removal);
      void removal.then(() => {
        if (removals.get(topic) === removal) removals.delete(topic);
      });
    },
  };
}
