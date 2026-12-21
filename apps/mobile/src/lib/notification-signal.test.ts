// The notification signal (B25; lib/notification-signal.ts): a counter that only grows, raised by the shell's user:
// topic listener; a hook that mounted after a signal sees the count it mounted with and nothing before it.
import { act, renderHook } from '@testing-library/react-native';
import {
  getNotificationTick,
  signalNotification,
  useNotificationTick,
} from './notification-signal';

describe('notification-signal', () => {
  it('counts each signal, and a mounted hook renders the new count', async () => {
    const before = getNotificationTick();
    const { result } = await renderHook(() => useNotificationTick());
    expect(result.current).toBe(before);
    await act(() => signalNotification());
    await act(() => signalNotification());
    expect(result.current).toBe(before + 2);
    expect(getNotificationTick()).toBe(before + 2);
  });

  it('stops telling a hook that unmounted', async () => {
    const { result, unmount } = await renderHook(() => useNotificationTick());
    const seen = result.current;
    await unmount();
    signalNotification();
    expect(result.current).toBe(seen);
  });
});
