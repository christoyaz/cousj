// The shell's listener on the member's user: topic (B25; 05 §8): once the member is in it joins user:<uid>, raises the
// notification signal on each notification.created and each join, and leaves when the member goes out.
// subscribeNotifications itself is tested in @cousj/api-client; here it is replaced by one the test drives.
import { act, renderHook } from '@testing-library/react-native';
import { getNotificationTick } from '../../../lib/notification-signal';
import { useNotificationTopic } from '../useNotificationTopic';

const USER = '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const NOTIFICATION = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';

type Handlers = { onCreated: (n: unknown) => void; onJoined: () => void };
const mockUnsubscribe = jest.fn();
const mockSubscribe = jest.fn<{ unsubscribe: () => void } | null, [unknown, string, Handlers]>();
const mockGetSession = jest.fn();

jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  subscribeNotifications: (client: unknown, id: string, handlers: Handlers) =>
    mockSubscribe(client, id, handlers),
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({ auth: { getSession: () => mockGetSession() as unknown } }),
}));

const handlers = () =>
  mockSubscribe.mock.calls[mockSubscribe.mock.calls.length - 1]?.[2] as Handlers;
const signedIn = () => Promise.resolve({ data: { session: { user: { id: USER } } } });

beforeEach(() => {
  mockSubscribe.mockReset();
  mockUnsubscribe.mockReset();
  mockGetSession.mockReset();
  mockSubscribe.mockReturnValue({ unsubscribe: mockUnsubscribe });
  mockGetSession.mockImplementation(signedIn);
});

describe('useNotificationTopic', () => {
  it('joins nothing before the member is in, and reads no session', async () => {
    await renderHook(() => useNotificationTopic({ active: false }));
    expect(mockGetSession).not.toHaveBeenCalled();
    expect(mockSubscribe).not.toHaveBeenCalled();
  });

  it("joins the member's own topic once they are in, and leaves when they go out", async () => {
    const { rerender } = await renderHook(
      ({ active }: { active: boolean }) => useNotificationTopic({ active }),
      { initialProps: { active: true } },
    );
    await act(async () => {});
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(mockSubscribe.mock.calls[0]?.[1]).toBe(USER);
    await rerender({ active: false });
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it('raises the signal on each notification.created and each join, and keeps nothing of the event', async () => {
    await renderHook(() => useNotificationTopic({ active: true }));
    await act(async () => {});
    const before = getNotificationTick();
    await act(() => handlers().onCreated({ notificationId: NOTIFICATION }));
    expect(getNotificationTick()).toBe(before + 1);
    await act(() => handlers().onJoined());
    expect(getNotificationTick()).toBe(before + 2);
  });

  it('joins nothing for a member with no session, a session read that fails, or a member gone before it answered', async () => {
    mockGetSession.mockImplementationOnce(() => Promise.resolve({ data: { session: null } }));
    const none = await renderHook(() => useNotificationTopic({ active: true }));
    await act(async () => {});
    await none.unmount();
    mockGetSession.mockImplementationOnce(() => Promise.reject(new Error('no storage')));
    const failed = await renderHook(() => useNotificationTopic({ active: true }));
    await act(async () => {});
    await failed.unmount();
    expect(mockSubscribe).not.toHaveBeenCalled();
    let answer: (value: unknown) => void = () => undefined;
    mockGetSession.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const gone = await renderHook(() => useNotificationTopic({ active: true }));
    await gone.unmount();
    await act(async () => {
      answer({ data: { session: { user: { id: USER } } } });
      await Promise.resolve();
    });
    expect(mockSubscribe).not.toHaveBeenCalled();
  });

  it('a topic that joined nothing (a client with no socket) is left without a fault', async () => {
    mockSubscribe.mockReturnValue(null);
    const { unmount } = await renderHook(() => useNotificationTopic({ active: true }));
    await act(async () => {});
    await expect(unmount()).resolves.not.toThrow();
  });
});
