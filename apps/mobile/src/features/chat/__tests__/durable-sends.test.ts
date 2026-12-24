// B96 (05 §9.3): a waiting message is replayed at the next launch with the id it was first sent with, and a
// quick reply written on the offline card joins the same queue.
import { act, renderHook } from '@testing-library/react-native';
import {
  clearWaitingSends,
  flushWaiting,
  queueQuickReply,
  restoreSends,
  takeWaiting,
} from '../waiting-sends';
import { useConversation } from '../conversation-queries';

const mockList = jest.fn();
const mockSend = jest.fn();
jest.mock('@cousj/api-client', () => ({
  listMessages: (...args: unknown[]) => mockList(...args) as unknown,
  sendMessage: (...args: unknown[]) => mockSend(...args) as unknown,
  markConversationRead: () => Promise.resolve({ data: null, error: null }),
  subscribeConversation: () => ({ unsubscribe: () => undefined }),
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'new-id' }));
jest.mock('../../offline-card/owner', () => ({ currentOwner: () => Promise.resolve('u1') }));
const mockStored = jest.fn();
const mockPut = jest.fn();
const mockDrop = jest.fn();
const mockFail = jest.fn();
jest.mock('../../offline-card/send-store', () => ({
  readSends: () => mockStored() as unknown,
  putSend: (...args: unknown[]) => {
    mockPut(...args);
    return Promise.resolve();
  },
  dropSend: (id: string) => {
    mockDrop(id);
    return Promise.resolve();
  },
  failSend: (id: string) => {
    mockFail(id);
    return Promise.resolve();
  },
}));

const open = { data: { conversation: { state: 'open' } }, error: null };
const stored = {
  conversationId: 'c1',
  clientMsgId: 'old-id',
  content: { body: 'At the gate' },
  at: '2026-12-21T04:00:00Z',
  failed: false,
};

beforeEach(() => {
  clearWaitingSends();
  jest.clearAllMocks();
  mockStored.mockResolvedValue([stored]);
  mockList.mockResolvedValue(open);
  mockSend.mockResolvedValue({ data: { messageId: 1, createdAt: 'x' }, error: null });
});

it('sends what the last launch left waiting, under its first id, and forgets it', async () => {
  await restoreSends();
  await flushWaiting();
  expect(mockSend).toHaveBeenCalledWith(
    {},
    'c1',
    stored.content,
    'old-id',
    expect.any(AbortSignal),
  );
  expect(mockDrop).toHaveBeenCalledWith('old-id');
});

it('restores nothing once the member signed out while it was reading', async () => {
  const reading = restoreSends();
  clearWaitingSends();
  await reading;
  expect(takeWaiting('c1')).toEqual([]);
});

it('marks a message the server refuses', async () => {
  mockSend.mockResolvedValue({ data: null, error: { code: 'conversation_closed' } });
  await restoreSends();
  await flushWaiting();
  expect(mockFail).toHaveBeenCalledWith('old-id');
});

it('keeps a quick reply while there is no network, and says it waits', async () => {
  mockList.mockResolvedValue({ data: null, error: { code: 'network' } });
  await expect(queueQuickReply('c1', 't1', 'at_pickup')).resolves.toBe('waiting');
  expect(mockPut).toHaveBeenCalledWith(
    'c1',
    't1',
    expect.objectContaining({ clientMsgId: 'new-id', content: { quickReply: 'at_pickup' } }),
  );
  expect(takeWaiting('c1')).toMatchObject([{ clientMsgId: 'new-id', waiting: true }]);
});

it('says a quick reply was sent, or could not be', async () => {
  await expect(queueQuickReply('c1', 't1', 'on_my_way')).resolves.toBe('sent');
  mockSend.mockResolvedValue({ data: null, error: { code: 'conversation_closed' } });
  await expect(queueQuickReply('c1', 't1', 'on_my_way')).resolves.toBe('failed');
});

it('does nothing at the root when nothing was kept', async () => {
  mockStored.mockResolvedValue([]);
  await restoreSends();
  await flushWaiting();
  expect(mockSend).not.toHaveBeenCalled();
});

it('tries a quick reply tapped while an older message of that chat is going out', async () => {
  let finish = () => {};
  mockSend.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ data: { messageId: 1, createdAt: 'x' }, error: null });
      }),
  );
  await restoreSends();
  const older = flushWaiting();
  await new Promise((resolve) => setImmediate(resolve));
  const tapped = queueQuickReply('c1', 't1', 'on_my_way');
  await new Promise((resolve) => setImmediate(resolve));
  finish();
  await older;
  await expect(tapped).resolves.toBe('sent');
  expect(mockSend.mock.calls.map((call: unknown[]) => call[3])).toEqual(['old-id', 'new-id']);
});

describe('an open chat keeps the disk copy in step', () => {
  const thread = {
    data: {
      conversation: { state: 'open', trip: { id: 't1' } },
      messages: [],
      hasMore: false,
    },
    error: null,
  };
  const ID = '00000000-0000-4000-8000-000000000001';

  async function openChat() {
    mockList.mockResolvedValue(thread);
    const view = await renderHook(() => useConversation(ID, false));
    await act(async () => {});
    return view;
  }

  it('writes a message as it is sent, and drops it once stored', async () => {
    const view = await openChat();
    await act(() => {
      view.result.current.send({ body: 'At the gate' });
      return Promise.resolve();
    });
    expect(mockPut).toHaveBeenCalledWith(
      ID,
      't1',
      expect.objectContaining({ clientMsgId: 'new-id', failed: false }),
    );
    expect(mockDrop).toHaveBeenCalledWith('new-id');
  });

  it('keeps one that found no network, and marks a refused one', async () => {
    mockSend.mockResolvedValueOnce({ data: null, error: { code: 'network' } });
    const view = await openChat();
    await act(() => {
      view.result.current.send({ body: 'At the gate' });
      return Promise.resolve();
    });
    expect(mockDrop).not.toHaveBeenCalled();
    await view.unmount();

    mockSend.mockResolvedValue({ data: null, error: { code: 'conversation_closed' } });
    mockPut.mockClear();
    await openChat();
    expect(mockPut).toHaveBeenLastCalledWith(
      ID,
      't1',
      expect.objectContaining({ clientMsgId: 'new-id', failed: true }),
    );
  });
});
