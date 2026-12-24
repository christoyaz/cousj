// The bell is read again on the return to the foreground (05 §7 ['counts'], §8's gap-fill), as Home's own read is.
import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useHome, useHomeBell } from '../home-queries';

const mockCalls: string[] = [];
let mockUnread = 0;
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../../lib/supabase', () => {
  const client = {
    rpc: (name: string) => ({
      abortSignal: () => {
        mockCalls.push(name);
        return Promise.resolve({
          data:
            name === 'get_unread_counts' ? { notifications: mockUnread, conversations: 0 } : null,
          error: null,
          status: 200,
        });
      },
    }),
  };
  return { getSupabase: () => client };
});
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useFocusEffect: (effect: () => void) => {
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]);
  },
}));

it('reads the unread count again when the app returns to the foreground on Home', async () => {
  const listeners: ((state: string) => void)[] = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _type: string,
    listener: (state: string) => void,
  ) => {
    listeners.push(listener);
    return { remove: jest.fn() };
  }) as never);
  const { result } = await renderHook(() => ({ home: useHome(), bell: useHomeBell() }));
  await act(() => Promise.resolve());
  expect(result.current.bell).toBe(0);
  mockUnread = 3; // came in while the app was in the background
  mockCalls.length = 0;
  await act(() => {
    for (const listener of listeners) listener('background');
    for (const listener of listeners) listener('active');
    return Promise.resolve();
  });
  await act(() => Promise.resolve());
  expect(mockCalls).toContain('get_home'); // control: Home itself reads again
  expect(result.current.bell).toBe(3);
});
