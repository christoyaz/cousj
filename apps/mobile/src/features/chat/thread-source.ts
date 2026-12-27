// What useConversation reads and writes: the 1:1 thread's calls here, a trip group's in group-source.ts (B92).
import {
  listMessages,
  markConversationRead,
  sendMessage,
  subscribeConversation,
  type ConversationTopicHandlers,
  type MessageContent,
  type MessagePageQuery,
  type RpcResult,
} from '@cousj/api-client';
import type { Conversation, Message, SentMessage } from '@cousj/schemas';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';

/** What the hook itself needs of a thread's header. */
export type ThreadHead = Pick<Conversation, 'state'>;

export interface ThreadPage<C extends ThreadHead = Conversation> {
  conversation: C;
  /** Newest first. */
  messages: readonly Message[];
  hasMore: boolean;
}

export interface ThreadSource<C extends ThreadHead = Conversation> {
  list(id: string, query: MessagePageQuery, signal: AbortSignal): Promise<RpcResult<ThreadPage<C>>>;
  send(
    id: string,
    content: MessageContent,
    clientMsgId: string,
    signal: AbortSignal,
  ): Promise<RpcResult<SentMessage>>;
  markRead(id: string, messageId: number, signal: AbortSignal): Promise<RpcResult<unknown>>;
  subscribe(id: string, handlers: ConversationTopicHandlers): { unsubscribe(): void } | null;
  /**
   * Whether the error of a later read, a send or the read marker says the thread is no longer the caller's to see: it is then dropped, and its
   * waiting messages are given up. A trip group only (B92).
   */
  gone?(error: AppError): boolean;
}

export const directSource: ThreadSource = {
  list: (id, query, signal) => listMessages(getSupabase(), id, query, signal),
  send: (id, content, clientMsgId, signal) =>
    sendMessage(getSupabase(), id, content, clientMsgId, signal),
  markRead: (id, messageId, signal) => markConversationRead(getSupabase(), id, messageId, signal),
  subscribe: (id, handlers) => subscribeConversation(getSupabase(), id, handlers),
};
