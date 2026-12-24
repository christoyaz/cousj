// M14: a failed re-read of a loaded list keeps the rows and says so (05 §4.1 S-ERR as amended S0-70, S0-71).
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { View } from 'react-native';
import { TestRootLayout } from '../../../test/TestRootLayout';
import { TabStack } from '../../shell';
import { ChatsScreen } from '../screens/ChatsScreen';

let mockFail = false;
let mockReads = 0;
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  listConversations: () => {
    mockReads += 1;
    return Promise.resolve(
      mockFail
        ? { data: null, error: { code: 'unknown', params: {} } }
        : {
            data: [
              {
                id: '3c000000-0000-4000-8000-000000000001',
                state: 'open',
                role: 'passenger',
                unreadCount: 0,
                openedAt: '2026-12-20T07:00:00Z',
                readOnlyAt: null,
                purgeAfter: '2027-01-20T07:00:00Z',
                otherReadAt: null,
                otherMember: { id: 'x', firstName: 'Karim', lastName: 'Haddad', verified: true },
                trip: {
                  id: 't',
                  status: 'scheduled',
                  direction: 'to_campus',
                  departureAt: '2026-12-26T07:00:00Z',
                  campus: { code: 'CST', shortName: 'CST' },
                },
                lastMessage: null,
              },
            ],
            error: null,
          },
    );
  },
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

it('keeps the list and shows a refresh strip', async () => {
  await Promise.resolve(
    renderRouter(
      {
        _layout: TestRootLayout,
        'chats/_layout': TabStack,
        'chats/index': ChatsScreen,
        other: () => <View />,
      },
      { initialUrl: '/chats' },
    ),
  );
  await screen.findByRole('button', { name: /Karim Haddad/ });
  mockFail = true;
  await act(async () => {
    router.push('/other');
    await Promise.resolve();
  });
  await act(async () => {
    router.back();
    await Promise.resolve();
  });
  await waitFor(() => expect(mockReads).toBe(2));
  await act(async () => {
    await Promise.resolve();
  });
  expect(screen.getByRole('button', { name: /Karim Haddad/ })).toBeOnTheScreen();
  expect(screen.queryByText(/refresh/i)).not.toBeNull();
});
