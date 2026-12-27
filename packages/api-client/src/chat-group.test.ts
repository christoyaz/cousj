// The trip group chat's calls (B92; 05 M71): the four RPCs by name and argument, and the roster_changed event on
// the member's own user: topic.
import { describe, expect, it, vi } from 'vitest';
import {
  listGroupConversations,
  listGroupMessages,
  markGroupRead,
  sendGroupMessage,
  subscribeGroupRoster,
  type GroupListClient,
  type GroupPageClient,
  type GroupReadClient,
  type GroupSendClient,
  type UserTopicClient,
} from '../index.ts';

const id = '5d1e2f3a-4b5c-4d6e-8f7a-9b0c1d2e3f4a';
const clientMsgId = '3e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b';
const signal = new AbortController().signal;

function rpcClient(data: unknown) {
  const rpc = vi.fn(() => ({
    abortSignal: () => Promise.resolve({ data, error: null, status: 200 }),
  }));
  return {
    rpc,
    client: { rpc } as unknown as GroupListClient &
      GroupPageClient &
      GroupReadClient &
      GroupSendClient,
  };
}

describe('the group RPCs', () => {
  it('lists the groups', async () => {
    const { rpc, client } = rpcClient([]);
    expect(await listGroupConversations(client, signal)).toEqual({ data: [], error: null });
    expect(rpc).toHaveBeenCalledWith('list_group_conversations');
  });
  it('reads a page, sending only the arguments given', async () => {
    const { rpc, client } = rpcClient({});
    const result = await listGroupMessages(client, id, { after: 3, limit: 100 }, signal);
    expect(rpc).toHaveBeenCalledWith('list_group_messages', {
      p_conversation_id: id,
      p_after: 3,
      p_limit: 100,
    });
    expect(result.error?.code).toBe('unknown');
  });

  it('refuses a page of another group and takes its own', async () => {
    const page = (conversationId: string) => ({
      conversation: {
        id: conversationId,
        kind: 'trip_group',
        role: 'passenger',
        trip: {
          id: '0b7e4c1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d',
          status: 'scheduled',
          direction: 'to_campus',
          campus: {
            id: '9c8b7a6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d',
            code: 'CST',
            short_name: 'Sciences',
          },
          departure_at: '2026-12-28T05:30:00+00:00',
          seats_left: 1,
        },
        topic_key: '00000000-0000-4000-8000-0000000000d1',
        members: [],
        last_message: null,
        unread_count: 0,
        state: 'open',
        opened_at: '2026-12-27T09:00:00+00:00',
        read_only_at: '2027-01-04T06:15:00+00:00',
        purge_after: '2027-02-03T06:15:00+00:00',
      },
      messages: [],
      has_more: false,
    });
    const other = await listGroupMessages(rpcClient(page(clientMsgId)).client, id, {}, signal);
    expect(other.error?.code).toBe('unknown');
    const own = await listGroupMessages(rpcClient(page(id)).client, id, {}, signal);
    expect(own.data?.conversation.id).toBe(id);
  });
  it('sends a line and moves the read marker', async () => {
    const sent = rpcClient({ message_id: 9, created_at: '2026-12-27T10:00:00+00:00' });
    await sendGroupMessage(sent.client, id, { quickReply: 'on_my_way' }, clientMsgId, signal);
    expect(sent.rpc).toHaveBeenCalledWith('send_message_to_group', {
      p_conversation_id: id,
      p_quick_reply: 'on_my_way',
      p_client_msg_id: clientMsgId,
    });
    const read = rpcClient({ read_at: '2026-12-27T10:00:00+00:00' });
    await markGroupRead(read.client, id, 9, signal);
    expect(read.rpc).toHaveBeenCalledWith('mark_group_read', {
      p_conversation_id: id,
      p_last_message_id: 9,
    });
  });
});

describe('subscribeGroupRoster', () => {
  it('passes on a parsed roster_changed of the member’s topic', () => {
    let emit: ((message: { event: string; payload: unknown }) => void) | undefined;
    const channel = {
      on: (_type: string, _filter: { event: string }, callback: typeof emit) => {
        emit = callback;
        return channel;
      },
      subscribe: () => undefined,
    };
    const client = {
      channel: vi.fn(() => channel),
      removeChannel: () => Promise.resolve(),
    } as unknown as UserTopicClient;
    const onRoster = vi.fn();
    subscribeGroupRoster(client, id, { onRoster, onJoined: vi.fn() });
    emit?.({ event: 'roster_changed', payload: { conversation_id: 'no' } });
    emit?.({ event: 'roster_changed', payload: { conversation_id: id } });
    expect(onRoster.mock.calls).toEqual([[id]]);
  });
});
