// M42's data hook (B35 part 3c; 05 M42, §8 `conversation:<id>`; 05 §2: a screen calls hooks, the hooks call
// the api-client). The calls themselves are @cousj/api-client's (their suites hold the parsing and the
// topic); here they are fakes the test answers, so what is held is the hook's own work: the newest page
// oldest first, the reads after a message.created or a rejoin, the sends and their retries under one
// client_msg_id, the read marker, and "Reconnecting…" after 5 s without the topic. Part 3d adds the older
// (`before`) pages and the queue of sends while offline (05 §9.1): one send at a time, in the order written; a
// send without network or answer waits and goes again on the rejoin and every 10 s, under its client_msg_id.
import type { Conversation, Message, MessagePage } from '@cousj/schemas';
import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import {
  CONVERSATION_READ_TIMEOUT_MS,
  QUEUED_RETRY_MS,
  RECONNECTING_AFTER_MS,
  useConversation,
} from '../conversation-queries';
import { clearWaitingSends } from '../waiting-sends';

type Result<T> =
  { data: T; error: null } | { data: null; error: { code: string; params?: object } };

interface Call<T> {
  args: unknown[];
  signal: AbortSignal;
  answer: (result: Result<T>) => void;
}

/** A fake call: it records its arguments and waits until the test answers it. */
function fakeCall<T>() {
  const calls: Call<T>[] = [];
  const fn = jest.fn(
    (...args: unknown[]) =>
      new Promise<Result<T>>((resolve) => {
        calls.push({ args, signal: args[args.length - 1] as AbortSignal, answer: resolve });
      }),
  );
  return { fn, calls };
}

const mockList = fakeCall<MessagePage>();
const mockSend = fakeCall<{ messageId: number; createdAt: string }>();
const mockMark = fakeCall<{ readAt: string }>();
let mockTopic: { onMessageCreated(id: number): void; onStatus(s: 'joined' | 'lost'): void };
const mockUnsubscribe = jest.fn();
let mockUuid = 0;

jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('expo-crypto', () => ({
  randomUUID: () => `00000000-0000-4000-8000-00000000000${String((mockUuid += 1))}`,
}));
jest.mock('@cousj/api-client', () => ({
  listMessages: (...args: unknown[]) => mockList.fn(...args),
  sendMessage: (...args: unknown[]) => mockSend.fn(...args),
  markConversationRead: (...args: unknown[]) => mockMark.fn(...args),
  subscribeConversation: (_client: unknown, _id: string, handlers: typeof mockTopic) => {
    mockTopic = handlers;
    return { unsubscribe: mockUnsubscribe };
  },
}));

const ID = '3c000000-0000-4000-8000-000000000001';

const CONVERSATION: Conversation = {
  id: ID,
  role: 'passenger',
  otherMember: {
    id: '3c000000-0000-4000-8000-0000000000a1',
    firstName: 'Karim',
    lastName: 'Haddad',
    verified: true,
  },
  trip: {
    id: '3c000000-0000-4000-8000-0000000000b1',
    status: 'scheduled',
    direction: 'to_campus',
    campus: { id: '3c000000-0000-4000-8000-0000000000c1', code: 'CST', shortName: 'Sciences' },
    departureAt: '2026-12-17T05:30:00Z',
  },
  lastMessage: null,
  unreadCount: 0,
  state: 'open',
  openedAt: '2026-12-15T08:00:00Z',
  readOnlyAt: '2026-12-24T08:00:00Z',
  purgeAfter: '2027-01-16T08:00:00Z',
  otherReadAt: null,
};

function msg(id: number, mine = false, extra: Partial<Message> = {}): Message {
  return {
    id,
    kind: 'text',
    body: `Message ${String(id)}`,
    quickReplyCode: null,
    removed: false,
    createdAt: `2026-12-16T08:${String(id).padStart(2, '0')}:00Z`,
    mine,
    clientMsgId: null,
    ...extra,
  };
}

/** A page as the server lists it: newest first. */
function page(
  messages: Message[],
  hasMore = false,
  conversation = CONVERSATION,
): Result<MessagePage> {
  return { data: { conversation, messages: [...messages].reverse(), hasMore }, error: null };
}

const fail = (code: string, params: object = {}) => ({ data: null, error: { code, params } });

async function answer<T>(call: Call<T> | undefined, result: Result<T>) {
  if (call === undefined) throw new Error('no such call');
  await act(async () => {
    call.answer(result);
    await Promise.resolve();
  });
}

function ready(result: { current: ReturnType<typeof useConversation> }) {
  const { query } = result.current;
  if (query.status !== 'ready') throw new Error(`not ready: ${query.status}`);
  return query;
}

async function opened(messages = [msg(1), msg(2, true)], focused = true) {
  const hook = await renderHook(({ f }: { f: boolean }) => useConversation(ID, f), {
    initialProps: { f: focused },
  });
  await answer(mockList.calls[0], page(messages));
  return hook;
}

beforeEach(() => {
  jest.useFakeTimers();
  for (const fake of [mockList, mockSend, mockMark]) {
    fake.calls.length = 0;
    fake.fn.mockClear();
  }
  mockUnsubscribe.mockClear();
  mockUuid = 0;
  // Each test starts with nothing left over from the one before.
  clearWaitingSends();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useConversation (B35 3c)', () => {
  it('reads the newest 30 and holds them oldest first under the thread', async () => {
    const { result } = await renderHook(() => useConversation(ID, true));
    expect(result.current.query).toEqual({ status: 'loading' });
    expect(mockList.calls[0]?.args.slice(1, 3)).toEqual([ID, { limit: 30 }]);
    await answer(mockList.calls[0], page([msg(1), msg(2, true)]));
    const query = ready(result);
    expect(query.conversation).toEqual(CONVERSATION);
    expect(query.messages.map((m) => m.id)).toEqual([1, 2]);
    expect(query.pending).toEqual([]);
  });

  it('gives up a read after 10 s, and an id that is no UUID reads as not found without a call', async () => {
    await renderHook(() => useConversation(ID, true));
    const signal = mockList.calls[0]?.signal;
    await act(() => jest.advanceTimersByTime(CONVERSATION_READ_TIMEOUT_MS));
    expect(signal?.aborted).toBe(true);
    const bad = await renderHook(() => useConversation('not-an-id', true));
    expect(bad.result.current.query).toEqual({ status: 'notFound' });
    expect(mockList.calls).toHaveLength(1);
  });

  it('reads not_found as notFound, and any other error as an error that retry() reads again', async () => {
    const { result } = await renderHook(() => useConversation(ID, true));
    await answer(mockList.calls[0], fail('not_found'));
    expect(result.current.query).toEqual({ status: 'notFound' });
    const other = await renderHook(() => useConversation(ID, true));
    await answer(mockList.calls[1], fail('network'));
    expect(other.result.current.query).toEqual({
      status: 'error',
      error: { code: 'network', params: {} },
      retrying: false,
    });
    await act(() => other.result.current.retry());
    expect(other.result.current.query).toMatchObject({ status: 'error', retrying: true });
    await answer(mockList.calls[2], page([msg(1)]));
    expect(ready(other.result).messages).toHaveLength(1);
  });

  it('reads after the newest id on a message.created, page after page, and once more for an event mid-read', async () => {
    const { result } = await opened();
    await act(() => mockTopic.onMessageCreated(3));
    expect(mockList.calls[1]?.args[2]).toEqual({ after: 2, limit: 100 });
    await act(() => mockTopic.onMessageCreated(5));
    expect(mockList.calls).toHaveLength(2);
    await answer(mockList.calls[1], page([msg(3), msg(4)], true));
    expect(mockList.calls[2]?.args[2]).toEqual({ after: 4, limit: 100 });
    await answer(mockList.calls[2], page([msg(5)]));
    expect(mockList.calls[3]?.args[2]).toEqual({ after: 5, limit: 100 });
    await answer(mockList.calls[3], page([]));
    expect(ready(result).messages.map((m) => m.id)).toEqual([1, 2, 3, 4, 5]);
    expect(mockList.calls).toHaveLength(4);
  });

  it('takes the header of each page: a thread turned read-only shows it', async () => {
    const { result } = await opened();
    await act(() => mockTopic.onMessageCreated(3));
    await answer(mockList.calls[1], page([], false, { ...CONVERSATION, state: 'read_only' }));
    expect(ready(result).conversation.state).toBe('read_only');
  });

  it('an event that comes while the first read runs is read once that read is in', async () => {
    await renderHook(() => useConversation(ID, true));
    await act(() => mockTopic.onMessageCreated(3));
    expect(mockList.calls).toHaveLength(1);
    await answer(mockList.calls[0], page([msg(1), msg(2)]));
    expect(mockList.calls[1]?.args[2]).toEqual({ after: 2, limit: 100 });
  });

  it('says Reconnecting after 5 s without the topic, reads what came in between on the rejoin, and stops saying it', async () => {
    const { result } = await opened();
    await act(() => mockTopic.onStatus('joined'));
    expect(ready(result).reconnecting).toBe(false);
    await act(() => mockTopic.onStatus('lost'));
    await act(() => jest.advanceTimersByTime(RECONNECTING_AFTER_MS - 1));
    expect(ready(result).reconnecting).toBe(false);
    await act(() => jest.advanceTimersByTime(1));
    expect(ready(result).reconnecting).toBe(true);
    await act(() => mockTopic.onStatus('joined'));
    expect(ready(result).reconnecting).toBe(false);
    expect(mockList.calls[1]?.args[2]).toEqual({ after: 2, limit: 100 });
  });

  it('shows a send at once, sends it with its client_msg_id, and holds the stored message in its place', async () => {
    const { result } = await opened();
    await act(() => result.current.send({ body: 'On my way' }));
    expect(ready(result).pending).toEqual([
      expect.objectContaining({
        clientMsgId: '00000000-0000-4000-8000-000000000001',
        failed: false,
      }),
    ]);
    expect(mockSend.calls[0]?.args.slice(1, 4)).toEqual([
      ID,
      { body: 'On my way' },
      '00000000-0000-4000-8000-000000000001',
    ]);
    await answer(mockSend.calls[0], {
      data: { messageId: 3, createdAt: '2026-12-16T08:03:00Z' },
      error: null,
    });
    const query = ready(result);
    expect(query.pending).toEqual([]);
    expect(query.messages.at(-1)).toEqual(
      msg(3, true, { body: 'On my way', clientMsgId: '00000000-0000-4000-8000-000000000001' }),
    );
  });

  it('holds one copy when the live read brings my message before the send answers', async () => {
    const { result } = await opened();
    await act(() => result.current.send({ quickReply: 'on_my_way' }));
    const clientMsgId = '00000000-0000-4000-8000-000000000001';
    await act(() => mockTopic.onMessageCreated(3));
    const mine = msg(3, true, {
      kind: 'quick_reply',
      body: null,
      quickReplyCode: 'on_my_way',
      clientMsgId,
    });
    await answer(mockList.calls[1], page([mine]));
    expect(ready(result).pending).toEqual([]);
    await answer(mockSend.calls[0], {
      data: { messageId: 3, createdAt: mine.createdAt },
      error: null,
    });
    expect(ready(result).messages.map((m) => m.id)).toEqual([1, 2, 3]);
    expect(ready(result).pending).toEqual([]);
  });

  it('a send stored above a message not read yet never moves the read cursor past it (round 1, F1)', async () => {
    const { result } = await opened();
    await act(() => mockTopic.onStatus('joined'));
    await act(() => mockTopic.onStatus('lost'));
    await act(() => result.current.send({ body: 'Still there?' }));
    await answer(mockSend.calls[0], {
      data: { messageId: 4, createdAt: '2026-12-16T08:04:00Z' },
      error: null,
    });
    await act(() => mockTopic.onStatus('joined'));
    expect(mockList.calls[1]?.args[2]).toEqual({ after: 2, limit: 100 });
    const clientMsgId = '00000000-0000-4000-8000-000000000001';
    await answer(
      mockList.calls[1],
      page([msg(3), msg(4, true, { body: 'Still there?', clientMsgId })]),
    );
    expect(ready(result).messages.map((m) => m.id)).toEqual([1, 2, 3, 4]);
    // The next read starts after the newest id a read brought, 4.
    await act(() => mockTopic.onMessageCreated(5));
    expect(mockList.calls[2]?.args[2]).toEqual({ after: 4, limit: 100 });
  });

  it('a mark that failed is tried again on the next render while focused (round 1, low)', async () => {
    const { rerender } = await opened([msg(1)], true);
    expect(mockMark.calls).toHaveLength(1);
    await answer(mockMark.calls[0], fail('network'));
    await rerender({ f: false });
    await rerender({ f: true });
    expect(mockMark.calls[1]?.args.slice(1, 3)).toEqual([ID, 1]);
  });

  it('marks a refused send failed with the refusal, and Retry sends it again under the same client_msg_id', async () => {
    const { result } = await opened();
    await act(() => result.current.send({ body: 'Hello' }));
    await answer(mockSend.calls[0], fail('rate_limited'));
    expect(ready(result).pending[0]).toMatchObject({ failed: true, waiting: false });
    expect(ready(result).refusal).toEqual({ code: 'rate_limited', params: {} });
    const clientMsgId = ready(result).pending[0]?.clientMsgId ?? '';
    await act(() => result.current.resend(clientMsgId));
    expect(ready(result).pending[0]?.failed).toBe(false);
    expect(ready(result).refusal).toBeNull();
    expect(mockSend.calls[1]?.args[3]).toBe(clientMsgId);
    await answer(
      mockSend.calls[1],
      fail('invalid_input', { field: 'body', rule: 'community_rules' }),
    );
    expect(ready(result).pending[0]?.failed).toBe(true);
    expect(ready(result).refusal).toEqual({
      code: 'invalid_input',
      params: { field: 'body', rule: 'community_rules' },
    });
  });

  it('sends nothing in a read-only thread', async () => {
    const hook = await renderHook(() => useConversation(ID, true));
    await answer(mockList.calls[0], page([msg(1)], false, { ...CONVERSATION, state: 'read_only' }));
    await act(() => hook.result.current.send({ body: 'Hello' }));
    expect(mockSend.calls).toHaveLength(0);
    expect(ready(hook.result).pending).toEqual([]);
  });

  it('marks the thread read up to the newest id while focused, once per new message of theirs', async () => {
    const { result, rerender } = await opened([msg(1), msg(2, true)], false);
    expect(mockMark.calls).toHaveLength(0);
    await rerender({ f: true });
    expect(mockMark.calls[0]?.args.slice(1, 3)).toEqual([ID, 2]);
    await answer(mockMark.calls[0], { data: { readAt: '2026-12-16T08:10:00Z' }, error: null });
    await act(() => result.current.send({ body: 'Hi' }));
    await answer(mockSend.calls[0], {
      data: { messageId: 3, createdAt: '2026-12-16T08:03:00Z' },
      error: null,
    });
    expect(mockMark.calls).toHaveLength(1);
    await act(() => mockTopic.onMessageCreated(4));
    await answer(mockList.calls[1], page([msg(4)]));
    expect(mockMark.calls[1]?.args.slice(1, 3)).toEqual([ID, 4]);
  });

  it('a send without network waits, with no refusal, and goes again under its client_msg_id on the rejoin (3d)', async () => {
    const { result } = await opened();
    await act(() => mockTopic.onStatus('joined'));
    await act(() => result.current.send({ body: 'Leaving now' }));
    await act(() => mockTopic.onStatus('lost'));
    await answer(mockSend.calls[0], fail('network'));
    expect(ready(result).pending[0]).toMatchObject({ failed: false, waiting: true });
    expect(ready(result).refusal).toBeNull();
    await act(() => mockTopic.onStatus('joined'));
    const clientMsgId = '00000000-0000-4000-8000-000000000001';
    expect(mockSend.calls[1]?.args.slice(2, 4)).toEqual([{ body: 'Leaving now' }, clientMsgId]);
    expect(ready(result).pending[0]?.waiting).toBe(false);
    await answer(mockSend.calls[1], {
      data: { messageId: 3, createdAt: '2026-12-16T08:03:00Z' },
      error: null,
    });
    expect(ready(result).pending).toEqual([]);
    expect(ready(result).messages.map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('a waiting send goes again every 10 s, also after no answer in time, and not after the screen goes (3d)', async () => {
    const { result, unmount } = await opened();
    await act(() => result.current.send({ body: 'Hello' }));
    await answer(mockSend.calls[0], fail('timeout'));
    expect(ready(result).pending[0]?.waiting).toBe(true);
    await act(() => jest.advanceTimersByTime(QUEUED_RETRY_MS - 1));
    expect(mockSend.calls).toHaveLength(1);
    await act(() => jest.advanceTimersByTime(1));
    expect(mockSend.calls).toHaveLength(2);
    await answer(mockSend.calls[1], fail('network'));
    await unmount();
    await act(() => jest.advanceTimersByTime(QUEUED_RETRY_MS * 3));
    expect(mockSend.calls).toHaveLength(2);
  });

  it('sends one at a time in the order written: a send behind a waiting one goes after it (3d)', async () => {
    const { result } = await opened();
    await act(() => result.current.send({ body: 'First' }));
    await act(() => result.current.send({ body: 'Second' }));
    expect(mockSend.calls).toHaveLength(1);
    await answer(mockSend.calls[0], fail('network'));
    expect(ready(result).pending.map((p) => p.waiting)).toEqual([true, true]);
    await act(() => result.current.send({ body: 'Third' }));
    // The new send tries the queue from its head: First again, under its own id.
    expect(mockSend.calls[1]?.args[2]).toEqual({ body: 'First' });
    await answer(mockSend.calls[1], {
      data: { messageId: 3, createdAt: '2026-12-16T08:03:00Z' },
      error: null,
    });
    expect(mockSend.calls[2]?.args[2]).toEqual({ body: 'Second' });
    await answer(mockSend.calls[2], fail('rate_limited'));
    // A refusal fails that one only: the next still goes.
    expect(mockSend.calls[3]?.args[2]).toEqual({ body: 'Third' });
    await answer(mockSend.calls[3], {
      data: { messageId: 4, createdAt: '2026-12-16T08:04:00Z' },
      error: null,
    });
    expect(ready(result).pending.map((p) => p.content)).toEqual([{ body: 'Second' }]);
    expect(ready(result).messages.map((m) => m.id)).toEqual([1, 2, 3, 4]);
  });

  it('a read that comes back sends the waiting queue at once (3d)', async () => {
    const { result } = await opened();
    await act(() => result.current.send({ body: 'Hello' }));
    await answer(mockSend.calls[0], fail('network'));
    await act(() => mockTopic.onMessageCreated(3));
    await answer(mockList.calls[1], page([msg(3)]));
    expect(mockSend.calls).toHaveLength(2);
  });

  it('reads older pages before the oldest id held, 30 at a time, until there are none (3d)', async () => {
    const hook = await renderHook(() => useConversation(ID, true));
    await answer(mockList.calls[0], page([msg(11), msg(12)], true));
    expect(ready(hook.result).older).toBe('more');
    await act(() => hook.result.current.loadOlder());
    expect(mockList.calls[1]?.args[2]).toEqual({ before: 11, limit: 30 });
    expect(ready(hook.result).older).toBe('loading');
    await act(() => hook.result.current.loadOlder());
    expect(mockList.calls).toHaveLength(2);
    await answer(mockList.calls[1], page([msg(9), msg(10)], true));
    expect(ready(hook.result).messages.map((m) => m.id)).toEqual([9, 10, 11, 12]);
    expect(ready(hook.result).older).toBe('more');
    await act(() => hook.result.current.loadOlder());
    await answer(mockList.calls[2], fail('network'));
    expect(ready(hook.result).older).toBe('failed');
    await act(() => hook.result.current.loadOlder());
    expect(mockList.calls[3]?.args[2]).toEqual({ before: 9, limit: 30 });
    await answer(mockList.calls[3], page([msg(8)], false));
    expect(ready(hook.result).older).toBe('none');
    await act(() => hook.result.current.loadOlder());
    expect(mockList.calls).toHaveLength(4);
    // An older page never moves the cursor of the live reads.
    await act(() => mockTopic.onMessageCreated(13));
    expect(mockList.calls[4]?.args[2]).toEqual({ after: 12, limit: 100 });
  });

  it('an older page keeps the header a newer read brought: it may be older than it (critique, low)', async () => {
    const hook = await renderHook(() => useConversation(ID, true));
    await answer(mockList.calls[0], page([msg(11), msg(12, true)], true));
    await act(() => hook.result.current.loadOlder());
    await act(() => mockTopic.onMessageCreated(13));
    const read = {
      ...CONVERSATION,
      otherReadAt: '2026-12-16T08:12:00Z',
      state: 'read_only' as const,
    };
    await answer(mockList.calls[2], page([msg(13)], false, read));
    await answer(mockList.calls[1], page([msg(10)], false));
    expect(ready(hook.result).conversation).toEqual(read);
    expect(ready(hook.result).messages.map((m) => m.id)).toEqual([10, 11, 12, 13]);
  });

  it('a first page with nothing beyond it has no older pages', async () => {
    const { result } = await opened();
    expect(ready(result).older).toBe('none');
  });

  it('leaves the topic and drops every answer when the screen goes', async () => {
    const { result, unmount } = await opened();
    await act(() => result.current.send({ body: 'Bye' }));
    const sendSignal = mockSend.calls[0]?.signal;
    await unmount();
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    expect(sendSignal?.aborted).toBe(true);
  });
});

describe('useConversation while the app is away (05 §8)', () => {
  const listeners: ((state: AppStateStatus) => void)[] = [];
  const go = async (state: AppStateStatus) => {
    await act(async () => {
      for (const listener of listeners) listener(state);
      await Promise.resolve();
    });
  };

  beforeEach(() => {
    listeners.length = 0;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove: jest.fn() };
    });
  });

  it('does not mark a message read while the app is in the background, and does on return', async () => {
    const hook = await opened();
    mockMark.calls.length = 0;
    await go('background');
    await act(async () => {
      mockTopic.onMessageCreated(3);
      await Promise.resolve();
    });
    await answer(mockList.calls.at(-1), page([msg(3)]));
    expect(ready(hook.result).messages.map((m) => m.id)).toEqual([1, 2, 3]);
    expect(mockMark.calls).toHaveLength(0);
    await go('active');
    expect(mockMark.calls.at(-1)?.args.slice(1, 3)).toEqual([ID, 3]);
  });

  it('reads what is newer when the app comes back', async () => {
    await opened();
    const reads = mockList.calls.length;
    await go('background');
    await go('active');
    expect(mockList.calls).toHaveLength(reads + 1);
  });

  it('reads again after a first read the app came back during', async () => {
    await renderHook(() => useConversation(ID, true));
    await go('background');
    await go('active');
    await answer(mockList.calls[0], page([msg(1)]));
    expect(mockList.calls).toHaveLength(2);
  });
});
