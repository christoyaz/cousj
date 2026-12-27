// The tab bar's counts (05 §3.3, S0-62; B25): Requests = requests and invites to answer, Chats = conversations
// with unread messages, from the reads the two tabs already make (list_ride_requests' To answer box and
// list_conversations), so no new server call. The shell reads them once the member is in and again when the
// app comes back to the foreground; the tabs' own reads publish theirs. A read that fails keeps what is shown.
// Trips has no read yet (a count RPC for "needs a decision" is not built): it stays 0, never faked.
import type { RideRequestRow, Conversation } from '@cousj/schemas';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { signalNotification } from '../../../lib/notification-signal';
import { beginTabRead, publishTabCount, resetTabCounts } from '../../../lib/tab-count-store';
import { TAB_COUNTS_TIMEOUT_MS, useTabCounts } from '../useTabCounts';

const mockListRideRequests = jest.fn();
const mockListConversations = jest.fn();
const mockFlag = jest.fn();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  listRideRequests: (...args: unknown[]) => mockListRideRequests(...args) as unknown,
  listConversations: (...args: unknown[]) => mockListConversations(...args) as unknown,
  getFeatureFlag: (...args: unknown[]) => mockFlag(...args) as unknown,
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const person = { id: 'p', firstName: 'Maya', lastName: 'Khoury', verified: false };
const request = (id: string, otherMember: RideRequestRow['otherMember'] = person) =>
  ({ id, otherMember }) as RideRequestRow;
const thread = (id: string, unreadCount: number) =>
  ({ id, otherMember: person, unreadCount }) as Conversation;
const ok = <T,>(data: T) => ({ data, error: null });
const failed = { data: null, error: { code: 'network', params: {} } };

let appStateListener: ((state: AppStateStatus) => void) | undefined;

beforeEach(() => {
  jest.clearAllMocks();
  resetTabCounts();
  appStateListener = undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListener = listener;
    return { remove: jest.fn() };
  });
  mockFlag.mockResolvedValue(ok(false));
  mockListRideRequests.mockResolvedValue(ok([request('1'), request('2'), request('3', null)]));
  mockListConversations.mockResolvedValue(ok([thread('a', 4), thread('b', 0), thread('c', 1)]));
});

describe('useTabCounts', () => {
  it('reads 0 everywhere and makes no call before the member is in', async () => {
    const { result } = await renderHook(() => useTabCounts({ active: false }));
    expect(result.current).toEqual({ trips: 0, requests: 0, chats: 0 });
    expect(mockListRideRequests).not.toHaveBeenCalled();
    expect(mockListConversations).not.toHaveBeenCalled();
  });

  it('reads the To answer box and the chats once the member is in', async () => {
    const { result } = await renderHook(() => useTabCounts({ active: true }));
    await waitFor(() => expect(result.current).toEqual({ trips: 0, requests: 2, chats: 2 }));
    expect(mockListRideRequests).toHaveBeenCalledWith(
      expect.anything(),
      'to_answer',
      expect.any(AbortSignal),
    );
  });

  it('does not hold the Requests and Chats badges back while the group count is read', async () => {
    mockFlag.mockReturnValue(new Promise(() => undefined));
    const { result } = await renderHook(() => useTabCounts({ active: true }));
    await waitFor(() => expect(result.current).toEqual({ trips: 0, requests: 2, chats: 2 }));
  });

  it('handles a group read that fails while the other reads are still out', async () => {
    mockFlag.mockRejectedValue(new Error('offline'));
    mockListRideRequests.mockReturnValue(new Promise(() => undefined));
    const { result, unmount } = await renderHook(() => useTabCounts({ active: true }));
    // Real turns of the event loop: Node reports a rejection nobody handles after one, and Jest fails the test.
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
    expect(result.current.requests).toBe(0);
    await unmount();
  });

  it('follows what a tab publishes after its own read', async () => {
    const { result } = await renderHook(() => useTabCounts({ active: true }));
    await waitFor(() => expect(result.current.requests).toBe(2));
    await act(() => {
      publishTabCount('requests', 0, beginTabRead());
      publishTabCount('chats', 9, beginTabRead());
    });
    expect(result.current).toEqual({ trips: 0, requests: 0, chats: 9 });
  });

  it('reads again when the app comes back to the foreground', async () => {
    const { result } = await renderHook(() => useTabCounts({ active: true }));
    await waitFor(() => expect(result.current.requests).toBe(2));
    mockListRideRequests.mockResolvedValue(ok([request('1')]));
    mockListConversations.mockResolvedValue(ok([]));
    await act(async () => {
      appStateListener?.('background');
      appStateListener?.('active');
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current).toEqual({ trips: 0, requests: 1, chats: 0 }));
    expect(mockListRideRequests).toHaveBeenCalledTimes(2);
  });

  it('reads again when a new notification comes in (05 §8)', async () => {
    const { result } = await renderHook(() => useTabCounts({ active: true }));
    await waitFor(() => expect(result.current.requests).toBe(2));
    mockListRideRequests.mockResolvedValue(ok([request('1')]));
    await act(async () => {
      signalNotification();
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.requests).toBe(1));
  });

  it('keeps the count it has when a read fails, and shows nothing when it never had one', async () => {
    mockListRideRequests.mockResolvedValue(failed);
    mockListConversations.mockRejectedValue(new Error('offline'));
    const { result } = await renderHook(() => useTabCounts({ active: true }));
    await waitFor(() => expect(mockListConversations).toHaveBeenCalled());
    expect(result.current).toEqual({ trips: 0, requests: 0, chats: 0 });
    await act(() => {
      publishTabCount('chats', 3, beginTabRead());
    });
    mockListConversations.mockRejectedValue(new Error('offline'));
    await act(async () => {
      appStateListener?.('active');
      await Promise.resolve();
    });
    expect(result.current.chats).toBe(3);
  });

  it('forgets the counts when the member goes out', async () => {
    const { result, rerender } = await renderHook(
      ({ active }: { active: boolean }) => useTabCounts({ active }),
      { initialProps: { active: true } },
    );
    await waitFor(() => expect(result.current.requests).toBe(2));
    await rerender({ active: false });
    expect(result.current).toEqual({ trips: 0, requests: 0, chats: 0 });
  });

  it('drops an answer that comes after the member went out', async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockListRideRequests.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result, rerender } = await renderHook(
      ({ active }: { active: boolean }) => useTabCounts({ active }),
      { initialProps: { active: true } },
    );
    await rerender({ active: false });
    await act(async () => {
      answer(ok([request('1')]));
      await Promise.resolve();
    });
    expect(result.current.requests).toBe(0);
  });

  it('does not let a slow shell read overwrite what a tab published after it started', async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockListRideRequests.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = await renderHook(() => useTabCounts({ active: true }));
    // The member answers a card: the tab's own, newer read says 0 while the shell's is still out.
    await act(() => {
      publishTabCount('requests', 0, beginTabRead());
    });
    await act(async () => {
      answer(ok([request('1'), request('2')]));
      await Promise.resolve();
    });
    expect(result.current.requests).toBe(0);
  });

  it('drops the answer of a foreground read that a newer one replaced', async () => {
    const answers: ((value: unknown) => void)[] = [];
    mockListRideRequests.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const { result } = await renderHook(() => useTabCounts({ active: true }));
    await act(async () => {
      appStateListener?.('active');
      await Promise.resolve();
    });
    expect(answers).toHaveLength(2);
    await act(async () => {
      answers[1]?.(ok([request('1')]));
      await Promise.resolve();
    });
    await act(async () => {
      answers[0]?.(ok([request('1'), request('2'), request('3')]));
      await Promise.resolve();
    });
    expect(result.current.requests).toBe(1);
  });

  it('aborts a read that has not answered in 10 s', async () => {
    jest.useFakeTimers();
    try {
      mockListRideRequests.mockReturnValue(new Promise(() => undefined));
      await renderHook(() => useTabCounts({ active: true }));
      const signal = (mockListRideRequests.mock.calls[0] as unknown[])[2] as AbortSignal;
      expect(signal.aborted).toBe(false);
      await act(() => {
        jest.advanceTimersByTime(TAB_COUNTS_TIMEOUT_MS);
      });
      expect(signal.aborted).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
