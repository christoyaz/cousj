// The chat's calls (B35; 03 §4.8; 05 M14, M42, §8; 09 §2.6: every answer is parsed with @cousj/schemas before
// the app sees it): list_conversations, list_messages, mark_conversation_read and send_message, each settled as
// the first run's reads are (the parsed answer, the server's parsed error or a fault on the way, never both), and
// the conversation: topic (02 §7.2), joined private, whose message.created events reach the app as a message id
// only after their payload is parsed.
import { describe, expect, it, vi } from 'vitest';
import {
  createClient,
  listConversations,
  listMessages,
  markConversationRead,
  sendMessage,
  subscribeConversation,
  type ConversationChannel,
  type ConversationListClient,
  type ConversationReadClient,
  type ConversationTopicClient,
  type Database,
  type MessageListClient,
  type SendMessageClient,
} from '../index.ts';

const conversationId = '5d1e2f3a-4b5c-4d6e-8f7a-9b0c1d2e3f4a';
const otherConversationId = '6e2f3a4b-5c6d-4e7f-9a8b-0c1d2e3f4a5b';
const clientMsgId = '3e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b';

const thread = {
  id: conversationId,
  role: 'driver',
  other_member: {
    id: '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
    first_name: 'Maya',
    last_name: 'Khoury',
    verified: false,
  },
  trip: {
    id: '0b7e4c1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d',
    status: 'scheduled',
    direction: 'from_campus',
    campus: {
      id: '9c8b7a6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d',
      code: 'CST',
      short_name: 'CST Mar Roukoz',
    },
    departure_at: '2026-12-16T14:30:00+00:00',
    latest_arrival_at: '2026-12-16T15:15:00+00:00',
    seats_left: 1,
    route_version: 1,
    edit_seq: 0,
  },
  last_message: null,
  unread_count: 0,
  state: 'open',
  opened_at: '2026-12-15T09:00:00+00:00',
  read_only_at: '2026-12-23T15:15:00+00:00',
  purge_after: '2027-01-14T15:15:00+00:00',
  other_read_at: null,
};

const parsedThread = {
  id: conversationId,
  role: 'driver',
  otherMember: {
    id: '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
    firstName: 'Maya',
    lastName: 'Khoury',
    verified: false,
  },
  trip: {
    id: '0b7e4c1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d',
    status: 'scheduled',
    direction: 'from_campus',
    campus: {
      id: '9c8b7a6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d',
      code: 'CST',
      shortName: 'CST Mar Roukoz',
    },
    departureAt: '2026-12-16T14:30:00+00:00',
  },
  lastMessage: null,
  unreadCount: 0,
  state: 'open',
  openedAt: '2026-12-15T09:00:00+00:00',
  readOnlyAt: '2026-12-23T15:15:00+00:00',
  purgeAfter: '2027-01-14T15:15:00+00:00',
  otherReadAt: null,
};

const message = {
  id: 1578,
  kind: 'text',
  body: 'Leaving now.',
  quick_reply_code: null,
  removed: false,
  created_at: '2026-12-15T17:12:00+00:00',
  is_mine: true,
  client_msg_id: clientMsgId,
};
const page = { conversation: thread, messages: [message], has_more: false };
const parsedPage = {
  conversation: parsedThread,
  messages: [
    {
      id: 1578,
      kind: 'text',
      body: 'Leaving now.',
      quickReplyCode: null,
      removed: false,
      createdAt: '2026-12-15T17:12:00+00:00',
      mine: true,
      clientMsgId,
    },
  ],
  hasMore: false,
};

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

function rpcClient(answer: Answer) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const call = (name: string, args?: unknown) => ({
    abortSignal: (signal: AbortSignal) => {
      calls.push({ name, args, signal });
      return answer();
    },
  });
  const client: ConversationListClient &
    MessageListClient &
    ConversationReadClient &
    SendMessageClient = { rpc: call };
  return { client, calls };
}

const ok = (data: unknown) => () => Promise.resolve({ data, error: null, status: 200 });
const failed = (error: unknown, status: number) => () =>
  Promise.resolve({ data: null, error, status });

const notFound = {
  code: 'PT404',
  message: 'not_found',
  details: '{"field" : "conversation_id"}',
  hint: 'errors.not_found',
};
const MALFORMED = { data: null, error: { code: 'unknown', params: {}, hint: null } };

describe('listConversations', () => {
  it('calls list_conversations() with no argument and parses the threads', async () => {
    const controller = new AbortController();
    const { client, calls } = rpcClient(ok([thread]));
    expect(await listConversations(client, controller.signal)).toEqual({
      data: [parsedThread],
      error: null,
    });
    expect(calls).toEqual([
      { name: 'list_conversations', args: undefined, signal: controller.signal },
    ]);
  });

  it("returns the server's account_inactive, and the unknown error on a malformed answer", async () => {
    const signal = new AbortController().signal;
    const inactive = {
      code: 'PT403',
      message: 'account_inactive',
      details: '{"reason" : "banned"}',
      hint: 'errors.account_inactive',
    };
    expect(
      (await listConversations(rpcClient(failed(inactive, 403)).client, signal)).error?.code,
    ).toBe('account_inactive');
    expect(await listConversations(rpcClient(ok({ conversations: [] })).client, signal)).toEqual(
      MALFORMED,
    );
  });
});

describe('listMessages', () => {
  it('sends only the conversation for the newest page, and parses it', async () => {
    const controller = new AbortController();
    const { client, calls } = rpcClient(ok(page));
    expect(await listMessages(client, conversationId, {}, controller.signal)).toEqual({
      data: parsedPage,
      error: null,
    });
    expect(calls).toEqual([
      {
        name: 'list_messages',
        args: { p_conversation_id: conversationId },
        signal: controller.signal,
      },
    ]);
  });

  it('sends p_before for older messages and p_after for newer ones, each with p_limit when given', async () => {
    const signal = new AbortController().signal;
    const { client, calls } = rpcClient(ok(page));
    await listMessages(client, conversationId, { before: 1578, limit: 30 }, signal);
    await listMessages(client, conversationId, { after: 1577 }, signal);
    expect(calls.map(({ args }) => args)).toEqual([
      { p_conversation_id: conversationId, p_before: 1578, p_limit: 30 },
      { p_conversation_id: conversationId, p_after: 1577 },
    ]);
  });

  it('is the unknown error when the header names another conversation than the one asked', async () => {
    const other = { ...page, conversation: { ...thread, id: otherConversationId } };
    expect(
      await listMessages(
        rpcClient(ok(other)).client,
        conversationId,
        {},
        new AbortController().signal,
      ),
    ).toEqual(MALFORMED);
  });

  it("returns the server's not_found for a thread that is not the caller's", async () => {
    expect(
      await listMessages(
        rpcClient(failed(notFound, 404)).client,
        conversationId,
        {},
        new AbortController().signal,
      ),
    ).toEqual({
      data: null,
      error: { code: 'not_found', params: { field: 'conversation_id' }, hint: 'errors.not_found' },
    });
  });
});

describe('markConversationRead', () => {
  it('sends the conversation and the last message read, and parses the marker', async () => {
    const signal = new AbortController().signal;
    const { client, calls } = rpcClient(ok({ read_at: '2026-12-15T17:12:00+00:00' }));
    expect(await markConversationRead(client, conversationId, 1578, signal)).toEqual({
      data: { readAt: '2026-12-15T17:12:00+00:00' },
      error: null,
    });
    expect(calls[0]).toMatchObject({
      name: 'mark_conversation_read',
      args: { p_conversation_id: conversationId, p_last_message_id: 1578 },
    });
  });

  it('is the unknown error on a malformed answer', async () => {
    expect(
      await markConversationRead(
        rpcClient(ok({ read_at: 'yesterday' })).client,
        conversationId,
        1578,
        new AbortController().signal,
      ),
    ).toEqual(MALFORMED);
  });
});

describe('sendMessage', () => {
  it('sends a body with its client_msg_id, and no quick reply', async () => {
    const signal = new AbortController().signal;
    const { client, calls } = rpcClient(
      ok({ message_id: 1579, created_at: '2026-12-15T17:13:00+00:00' }),
    );
    expect(
      await sendMessage(client, conversationId, { body: 'Leaving now.' }, clientMsgId, signal),
    ).toEqual({ data: { messageId: 1579, createdAt: '2026-12-15T17:13:00+00:00' }, error: null });
    expect(calls[0]).toMatchObject({
      name: 'send_message',
      args: {
        p_conversation_id: conversationId,
        p_body: 'Leaving now.',
        p_client_msg_id: clientMsgId,
      },
    });
  });

  it('sends a quick reply by its code, and no body', async () => {
    const signal = new AbortController().signal;
    const { client, calls } = rpcClient(
      ok({ message_id: 1580, created_at: '2026-12-15T17:14:00+00:00' }),
    );
    await sendMessage(client, conversationId, { quickReply: 'on_my_way' }, clientMsgId, signal);
    expect(calls[0]?.args).toEqual({
      p_conversation_id: conversationId,
      p_quick_reply: 'on_my_way',
      p_client_msg_id: clientMsgId,
    });
  });

  it("returns the server's invalid_input for a listed term, with its field and rule", async () => {
    const refused = {
      code: 'P0001',
      message: 'invalid_input',
      details: '{"field" : "body", "rule" : "community_rules"}',
      hint: 'errors.invalid_input',
    };
    expect(
      await sendMessage(
        rpcClient(failed(refused, 400)).client,
        conversationId,
        { body: 'a listed term' },
        clientMsgId,
        new AbortController().signal,
      ),
    ).toEqual({
      data: null,
      error: {
        code: 'invalid_input',
        params: { field: 'body', rule: 'community_rules' },
        hint: 'errors.invalid_input',
      },
    });
  });
});

/**
 * A fake of the part of realtime-js subscribeConversation uses. As RealtimeClient does, it hands back the channel it
 * still holds for a topic, and a channel stays held until its removal is let through (`finishRemovals`).
 */
function topicClient() {
  interface FakeChannel extends ConversationChannel {
    topic: string;
    events: string[];
    broadcast?: (message: { event: string; payload: unknown }) => void;
    status?: (state: string, error?: Error) => void;
  }
  const held = new Map<string, FakeChannel>();
  const made: FakeChannel[] = [];
  const topics: { topic: string; options: unknown }[] = [];
  const waiting: (() => void)[] = [];
  const removeChannel = vi.fn(
    (channel: ConversationChannel) =>
      new Promise<string>((resolve) => {
        waiting.push(() => {
          const fake = channel as FakeChannel;
          if (held.get(fake.topic) === fake) held.delete(fake.topic);
          resolve('ok');
        });
      }),
  );
  const client: ConversationTopicClient = {
    channel(topic, options) {
      topics.push({ topic, options });
      const existing = held.get(topic);
      if (existing !== undefined) return existing;
      const channel: FakeChannel = {
        topic,
        events: [],
        on(_type, filter, callback) {
          channel.events.push(filter.event);
          channel.broadcast = callback;
          return channel;
        },
        subscribe(callback) {
          // realtime-js joins only a closed channel: a held one that already joined says nothing again.
          if (channel.status === undefined) channel.status = callback;
          return channel;
        },
      };
      held.set(topic, channel);
      made.push(channel);
      return channel;
    },
    removeChannel,
  };
  const latest = () => made[made.length - 1];
  return {
    client,
    topics,
    made,
    removeChannel,
    send: (message: { event: string; payload: unknown }) => latest()?.broadcast?.(message),
    status: (state: string) => latest()?.status?.(state),
    async finishRemovals() {
      await flush();
      for (const done of waiting.splice(0)) done();
      await flush();
    },
  };
}

async function flush() {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

describe('subscribeConversation', () => {
  it('joins conversation:<id> as a private channel and listens to message.created only', () => {
    const fake = topicClient();
    subscribeConversation(fake.client, conversationId, {
      onMessageCreated: vi.fn(),
      onStatus: vi.fn(),
    });
    expect(fake.topics).toEqual([
      { topic: `conversation:${conversationId}`, options: { config: { private: true } } },
    ]);
    expect(fake.made[0]?.events).toEqual(['message.created']);
  });

  it('hands on the id of a well-formed message.created, and drops anything else', () => {
    const fake = topicClient();
    const onMessageCreated = vi.fn();
    subscribeConversation(fake.client, conversationId, { onMessageCreated, onStatus: vi.fn() });
    fake.send({ event: 'message.created', payload: { message_id: 1579 } });
    fake.send({ event: 'message.created', payload: { message_id: 1580, body: 'a text' } });
    fake.send({ event: 'message.created', payload: { message_id: '1581' } });
    fake.send({ event: 'trip.updated', payload: { message_id: 1582 } });
    expect(onMessageCreated.mock.calls).toEqual([[1579]]);
  });

  it("hands on a message.created that carries Realtime's own message id, as the server delivers it", () => {
    const fake = topicClient();
    const onMessageCreated = vi.fn();
    subscribeConversation(fake.client, conversationId, { onMessageCreated, onStatus: vi.fn() });
    fake.send({
      event: 'message.created',
      payload: { id: '0f5c1a2e-7b3d-4e8a-9c6b-2d4f6a8c0e1b', message_id: 1579 },
    });
    expect(onMessageCreated.mock.calls).toEqual([[1579]]);
  });

  it("reports 'joined' when subscribed and 'lost' on an error, a time-out or a close", () => {
    const fake = topicClient();
    const onStatus = vi.fn();
    subscribeConversation(fake.client, conversationId, { onMessageCreated: vi.fn(), onStatus });
    for (const state of ['SUBSCRIBED', 'CHANNEL_ERROR', 'SUBSCRIBED', 'TIMED_OUT', 'CLOSED']) {
      fake.status(state);
    }
    expect(onStatus.mock.calls).toEqual([['joined'], ['lost'], ['joined'], ['lost'], ['lost']]);
  });

  it('removes the channel once on unsubscribe, after which nothing more is handed on', async () => {
    const fake = topicClient();
    const onMessageCreated = vi.fn();
    const onStatus = vi.fn();
    const subscription = subscribeConversation(fake.client, conversationId, {
      onMessageCreated,
      onStatus,
    });
    subscription?.unsubscribe();
    subscription?.unsubscribe();
    fake.send({ event: 'message.created', payload: { message_id: 1579 } });
    fake.status('CLOSED');
    await fake.finishRemovals();
    expect(fake.removeChannel).toHaveBeenCalledTimes(1);
    expect(onMessageCreated).not.toHaveBeenCalled();
    expect(onStatus).not.toHaveBeenCalled();
  });

  it('joins a thread opened again only once the old channel is removed, on a fresh channel (round 1, F1)', async () => {
    const fake = topicClient();
    const first = subscribeConversation(fake.client, conversationId, {
      onMessageCreated: vi.fn(),
      onStatus: vi.fn(),
    });
    fake.status('SUBSCRIBED');
    first?.unsubscribe();
    const onMessageCreated = vi.fn();
    const onStatus = vi.fn();
    subscribeConversation(fake.client, conversationId, { onMessageCreated, onStatus });
    await flush();
    // The old channel is still closing: nothing joined yet, so the closing one is not handed back.
    expect(fake.made).toHaveLength(1);
    await fake.finishRemovals();
    expect(fake.made).toHaveLength(2);
    fake.status('SUBSCRIBED');
    fake.send({ event: 'message.created', payload: { message_id: 1579 } });
    expect(onStatus.mock.calls).toEqual([['joined']]);
    expect(onMessageCreated.mock.calls).toEqual([[1579]]);
  });

  it('joins nothing when unsubscribed while waiting for the old removal', async () => {
    const fake = topicClient();
    subscribeConversation(fake.client, conversationId, {
      onMessageCreated: vi.fn(),
      onStatus: vi.fn(),
    })?.unsubscribe();
    subscribeConversation(fake.client, conversationId, {
      onMessageCreated: vi.fn(),
      onStatus: vi.fn(),
    })?.unsubscribe();
    await fake.finishRemovals();
    expect(fake.made).toHaveLength(1);
    expect(fake.removeChannel).toHaveBeenCalledTimes(1);
  });

  it("reads as 'lost' when the client throws while joining", () => {
    const onStatus = vi.fn();
    const broken: ConversationTopicClient = {
      channel() {
        throw new Error('the socket is gone');
      },
      removeChannel: () => Promise.resolve('ok'),
    };
    expect(
      subscribeConversation(broken, conversationId, { onMessageCreated: vi.fn(), onStatus }),
    ).not.toBeNull();
    expect(onStatus.mock.calls).toEqual([['lost']]);
  });

  it('joins nothing for an id that is not a UUID, so no other topic can be named', () => {
    const fake = topicClient();
    for (const id of [
      `${conversationId}:x`,
      'user:7a8b9c0d',
      '',
      conversationId.toUpperCase() + ' ',
    ]) {
      expect(
        subscribeConversation(fake.client, id, { onMessageCreated: vi.fn(), onStatus: vi.fn() }),
      ).toBeNull();
    }
    expect(fake.topics).toEqual([]);
  });
});

describe('the typed client', () => {
  it('fits the chat callers and the topic as it is (checked by tsc)', () => {
    const client = createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const lister: ConversationListClient = client;
    const pager: MessageListClient = client;
    const marker: ConversationReadClient = client;
    const sender: SendMessageClient = client;
    const topic: ConversationTopicClient = client;
    for (const fits of [lister, pager, marker, sender, topic]) expect(fits).toBe(client);
  });
});
