// A message still waiting for the network when the member leaves its chat (05 §9.1, D8: retried with the same
// client_msg_id while the app is alive). It is kept in memory only, forgotten at sign-out and account change.
import type { Conversation, Message, MessagePage } from '@cousj/schemas';
import { act, renderHook } from '@testing-library/react-native';
import { useConversation } from '../conversation-queries';
import {
  clearWaitingSends,
  flushWaiting,
  keepWaiting,
  takeWaiting,
  waitingEpoch,
} from '../waiting-sends';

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
const mockUnsubscribe = jest.fn();
let mockUuid = 0;

let mockAuth: undefined | ((event: string, session: { user: { id: string } } | null) => void);
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: {
      onAuthStateChange: (listener: NonNullable<typeof mockAuth>) => {
        mockAuth = listener;
        listener('INITIAL_SESSION', { user: { id: 'me' } });
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
    },
  }),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => `00000000-0000-4000-8000-00000000000${String((mockUuid += 1))}`,
}));
jest.mock('@cousj/api-client', () => ({
  listMessages: (...args: unknown[]) => mockList.fn(...args),
  sendMessage: (...args: unknown[]) => mockSend.fn(...args),
  markConversationRead: (...args: unknown[]) => mockMark.fn(...args),
  subscribeConversation: () => ({ unsubscribe: mockUnsubscribe }),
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
});

afterEach(() => {
  jest.useRealTimers();
});

/** A message written with no network, then the member leaves the chat. */
async function leftWaiting(body = 'I am at the bus stop') {
  const first = await opened();
  await act(() => first.result.current.send({ body }));
  await answer(mockSend.calls[0], fail('network'));
  await first.unmount();
}

async function back(conversation = CONVERSATION) {
  const again = await renderHook(() => useConversation(ID, true));
  await answer(mockList.calls.at(-1), page([msg(1), msg(2, true)], false, conversation));
  return again;
}

const clientIds = () => mockSend.calls.map((call) => call.args[3]);
const CLOSED: Conversation = { ...CONVERSATION, state: 'read_only' };

beforeEach(() => {
  // Signed in as the same member again (the listener stays from the first chat opened).
  if (mockAuth !== undefined) mockAuth('SIGNED_IN', { user: { id: 'me' } });
  clearWaitingSends();
});

describe('a message waiting for the network, after the member leaves the chat (05 §9.1)', () => {
  it('is still there on return, and goes once, under its client_msg_id', async () => {
    await leftWaiting();
    const again = await back();
    expect(ready(again.result).pending).toHaveLength(1);
    expect(clientIds()).toHaveLength(2);
    expect(clientIds()[1]).toBe(clientIds()[0]);
    await answer(mockSend.calls[1], {
      data: { messageId: 3, createdAt: '2026-12-16T08:03:00Z' },
      error: null,
    });
    expect(ready(again.result).pending).toHaveLength(0);
    expect(ready(again.result).messages.map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('goes while the member is elsewhere, and is not sent again', async () => {
    await leftWaiting();
    const flushed = flushWaiting();
    await answer(mockList.calls[1], page([msg(1), msg(2, true)]));
    expect(clientIds()).toHaveLength(2);
    expect(clientIds()[1]).toBe(clientIds()[0]);
    await answer(mockSend.calls[1], {
      data: { messageId: 3, createdAt: '2026-12-16T08:03:00Z' },
      error: null,
    });
    await act(() => flushed);
    await act(() => flushWaiting());
    expect(clientIds()).toHaveLength(2);
    const again = await back();
    expect(ready(again.result).pending).toHaveLength(0);
  });

  it('is forgotten at sign-out, also when the screen goes after it', async () => {
    const first = await opened();
    await act(() => first.result.current.send({ body: 'Secret of the first account' }));
    await answer(mockSend.calls[0], fail('network'));
    mockAuth?.('SIGNED_OUT', null);
    await first.unmount();
    await act(() => flushWaiting());
    const again = await back();
    expect(ready(again.result).pending).toHaveLength(0);
    expect(mockList.calls).toHaveLength(2);
    expect(clientIds()).toHaveLength(1);
  });

  it('is forgotten when another account signs in', async () => {
    await leftWaiting();
    mockAuth?.('SIGNED_IN', { user: { id: 'someone-else' } });
    const again = await back();
    expect(ready(again.result).pending).toHaveLength(0);
    expect(clientIds()).toHaveLength(1);
  });

  it('is kept when the same account refreshes its session', async () => {
    await leftWaiting();
    mockAuth?.('TOKEN_REFRESHED', { user: { id: 'me' } });
    const again = await back();
    expect(ready(again.result).pending).toHaveLength(1);
  });

  it('is not sent into a chat closed meanwhile: it shows as failed', async () => {
    await leftWaiting();
    const again = await back(CLOSED);
    expect(ready(again.result).pending).toMatchObject([{ failed: true }]);
    expect(clientIds()).toHaveLength(1);
  });

  it('is not sent from elsewhere into a closed or blocked chat', async () => {
    await leftWaiting();
    const flushed = flushWaiting();
    await answer(mockList.calls[1], page([msg(1)], false, CLOSED));
    await act(() => flushed);
    await act(() => flushWaiting());
    expect(clientIds()).toHaveLength(1);
    expect(mockList.calls).toHaveLength(2);
    const again = await back(CLOSED);
    expect(ready(again.result).pending).toMatchObject([{ failed: true }]);
  });

  it('that the server refuses from elsewhere is not tried again', async () => {
    await leftWaiting();
    const flushed = flushWaiting();
    await answer(mockList.calls[1], page([msg(1)]));
    await answer(mockSend.calls[1], fail('invalid_state', { reason: 'read_only' }));
    await act(() => flushed);
    await act(() => flushWaiting());
    expect(clientIds()).toHaveLength(2);
  });

  it('is tried again after a server fault on the read before it', async () => {
    await leftWaiting();
    const flushed = flushWaiting();
    await answer(mockList.calls[1], fail('internal'));
    await act(() => flushed);
    const again = flushWaiting();
    await answer(mockList.calls[2], page([msg(1)]));
    expect(clientIds()).toHaveLength(2);
    await answer(mockSend.calls[1], fail('network'));
    await act(() => again);
  });

  it('is not tried again in a chat that is no longer there', async () => {
    await leftWaiting();
    const flushed = flushWaiting();
    await answer(mockList.calls[1], fail('not_found'));
    await act(() => flushed);
    await act(() => flushWaiting());
    expect(mockList.calls).toHaveLength(2);
  });

  it('keeps what two screens of one chat each left, oldest first', () => {
    const send = (n: number) => ({
      clientMsgId: `00000000-0000-4000-8000-00000000010${String(n)}`,
      content: { body: `n${String(n)}` },
      at: `2026-12-16T08:0${String(n)}:00Z`,
      failed: false,
      waiting: true,
    });
    keepWaiting(ID, [send(2)], waitingEpoch());
    keepWaiting(ID, [send(1)], waitingEpoch());
    expect(takeWaiting(ID).map((p) => p.content.body)).toEqual(['n1', 'n2']);
  });
});
