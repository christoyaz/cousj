// The Chats tab reads again while it stays mounted (05 §8): on a new notification (an accepted request opens a
// chat, 05 M14 Accept) and when the app comes back to the foreground. Fictitious data only.
import { act, cleanup } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { signalNotification } from '../../../lib/notification-signal';
import { renderWithI18n } from '../../../test/render';
import { ChatsScreen } from '../screens/ChatsScreen';

const mockRefresh = jest.fn();
jest.mock('../queries', () => ({
  useChats: () => ({ query: { status: 'loading' }, retry: jest.fn(), refresh: mockRefresh }),
}));
// The header's bell reads its own count (B25): none here.
jest.mock('../../home', () => ({ BellButton: () => null, useHomeBell: () => 0 }));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  Stack: { Screen: () => null },
  useFocusEffect: () => undefined,
  useRouter: () => ({ push: jest.fn() }),
}));

const listeners: ((state: AppStateStatus) => void)[] = [];

beforeEach(() => {
  mockRefresh.mockClear();
  listeners.length = 0;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.push(listener);
    return { remove: jest.fn() };
  });
});

afterEach(async () => {
  await cleanup();
});

describe('ChatsScreen reads again (M14)', () => {
  it('on a new notification, not on mount', async () => {
    await renderWithI18n(<ChatsScreen />);
    expect(mockRefresh).not.toHaveBeenCalled();
    await act(() => signalNotification());
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('when the app comes back to the foreground', async () => {
    await renderWithI18n(<ChatsScreen />);
    await act(() => {
      for (const listener of listeners) listener('background');
      for (const listener of listeners) listener('active');
    });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });
});
