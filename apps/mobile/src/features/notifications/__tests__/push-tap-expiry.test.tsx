// 05 §12.3: a tap received while signed out is kept in memory and "expired after 10 minutes", counted from when
// the app received it, not from when the push was delivered. The real tap port over a fake expo-notifications.
import { act, renderHook } from '@testing-library/react-native';
import { expoTapPort } from '../../../lib/push-native';
import { usePushOpen } from '../usePushOpen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => undefined }));
let mockLast: unknown = null;
const mockListeners = new Set<(response: unknown) => void>();
/** As the library: the response is kept as the last one and handed to every listener. */
const tap = (response: unknown) => {
  mockLast = response;
  for (const listener of [...mockListeners]) listener(response);
};
jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'default',
  addNotificationResponseReceivedListener: (listener: (response: unknown) => void) => {
    mockListeners.add(listener);
    return { remove: () => mockListeners.delete(listener) };
  },
  getLastNotificationResponse: () => mockLast,
  clearLastNotificationResponse: () => {
    mockLast = null;
  },
}));
const ID = '00000000-0000-4000-8000-000000000031';
const tapped = (at: number) => ({
  actionIdentifier: 'default',
  notification: {
    date: at,
    request: { identifier: `d-${at}`, content: { data: { type: 'trip.cancelled', id: ID } } },
  },
});
// The member who signs in now is not the one the push was for: the row is not theirs.
const client = {
  rpc: (name: string) => ({
    abortSignal: () =>
      Promise.resolve({
        data:
          name === 'list_notifications' ? { notifications: [], has_more: false } : { marked: 0 },
        error: null,
        status: 200,
      }),
  }),
};
const flush = () =>
  act(async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  });

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-24T08:00:00Z') });
  mockPush.mockClear();
});
afterEach(() => jest.useRealTimers());

it.each([
  ['control: 1 minute', 1, 1],
  ['3 hours', 180, 0],
])('a tap made while signed out, then a sign-in %s later', async (_name, minutes, opened) => {
  const port = expoTapPort();
  const { rerender } = await renderHook(
    ({ active }: { active: boolean }) => usePushOpen({ active, port, client }),
    { initialProps: { active: false } },
  );
  tap(tapped(Date.now()));
  await act(() => jest.advanceTimersByTimeAsync(minutes * 60_000));
  await rerender({ active: true });
  await flush();
  expect(mockPush).toHaveBeenCalledTimes(opened);
});

it('a push delivered hours ago and tapped now is opened', async () => {
  const port = expoTapPort();
  await renderHook(() => usePushOpen({ active: true, port, client }));
  await act(() => {
    tap(tapped(Date.now() - 3 * 60 * 60_000));
    return Promise.resolve();
  });
  await flush();
  expect(mockPush).toHaveBeenCalledTimes(1);
});
