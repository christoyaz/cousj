// The Chats tab holds the notifications bell in its header (M14 board). Fictitious data only.
import { cleanup, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { View } from 'react-native';
import { TestRootLayout } from '../../../test/TestRootLayout';
import { TabStack } from '../../shell';
import { ChatsScreen } from '../screens/ChatsScreen';

jest.mock('../queries', () => ({
  useChats: () => ({ query: { status: 'loading' }, retry: jest.fn(), refresh: jest.fn() }),
}));
jest.mock('../../home/home-queries', () => ({ useHomeBell: () => 2 }));

afterEach(async () => {
  await cleanup();
});

describe('ChatsScreen header (M14)', () => {
  it('holds the bell, which opens the notifications', async () => {
    const rendered = renderRouter(
      {
        _layout: TestRootLayout,
        'chats/_layout': TabStack,
        'chats/index': ChatsScreen,
        notifications: () => <View testID="notifications-stub" />,
      },
      { initialUrl: '/chats' },
    );
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    expect(rendered.getPathname()).toBe('/notifications');
  });
});
