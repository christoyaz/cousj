// "Opening it clears the bell's count" (05 M43, S0-121). Real router, InboxRoute and useHomeBell; the fake server's
// count is exact, and a write answers once it has committed, so a count read sent meanwhile still has the rows.
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Text } from 'react-native';
import { appI18n } from '../../../lib/i18n';
import { AppThemeProvider } from '../../../theme/AppThemeProvider';
import { useHomeBell } from '../../home/home-queries';
import { InboxRoute } from '../index';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
let mockUnread = 2;
let mockPageDelay = 0;
/** How long the write takes to commit (and so to answer); a count read sent meanwhile still has the rows. */
let mockCommit = 0;
const mockLog: string[] = [];
jest.mock('../../../lib/supabase', () => {
  const client = {
    rpc: (name: string) => ({
      abortSignal: (signal: AbortSignal) => {
        mockLog.push(name);
        let data: unknown;
        if (name === 'get_unread_counts') data = { notifications: mockUnread, conversations: 0 };
        else if (name === 'mark_notifications_read') {
          data = { marked: mockUnread };
          if (mockCommit === 0) mockUnread = 0;
          else
            setTimeout(() => {
              mockUnread = 0;
            }, mockCommit);
        } else
          data = {
            notifications: [
              {
                id: '00000000-0000-4000-8000-000000000001',
                type: 'trip.cancelled',
                ctx: {},
                deep_link: null,
                created_at: '2026-12-24T07:00:00Z',
                read_at: null,
              },
            ],
            has_more: false,
          };
        const delay =
          name === 'list_notifications'
            ? mockPageDelay
            : name === 'mark_notifications_read'
              ? mockCommit + 5
              : 5;
        return new Promise((resolve) => {
          const timer = setTimeout(() => resolve({ data, error: null, status: 200 }), delay);
          signal.addEventListener('abort', () => {
            clearTimeout(timer);
            resolve({ data: null, error: { message: 'AbortError' }, status: 0 });
          });
        });
      },
    }),
  };
  return { getSupabase: () => client };
});

const All = ({ children }: { children: ReactNode }) => (
  <AppThemeProvider>
    <I18nextProvider i18n={appI18n}>{children}</I18nextProvider>
  </AppThemeProvider>
);
function Home() {
  const router = useRouter();
  const bell = useHomeBell();
  return (
    <Text testID="bell" onPress={() => router.push('/notifications')}>{`unread ${bell}`}</Text>
  );
}
const wait = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms); // renderRouter's clock is fake
  });

async function visit(pageDelay: number, stay: number, commit = 0) {
  mockCommit = commit;
  mockUnread = 2;
  mockPageDelay = pageDelay;
  mockLog.length = 0;
  await renderRouter({ index: Home, notifications: InboxRoute }, { initialUrl: '/', wrapper: All });
  await wait(50);
  expect(screen.getByTestId('bell')).toHaveTextContent('unread 2');
  await fireEvent.press(screen.getByTestId('bell'));
  await wait(stay);
  await fireEvent.press(screen.getByTestId('inbox.back'));
  await wait(400);
}

it('control: the page answered before Back, so the bell is clear', async () => {
  await visit(5, 200);
  expect(mockUnread).toBe(0);
  expect(screen.getByTestId('bell')).toHaveTextContent('unread 0');
});
it('control: Back before the page answered, the write commits before the count is read', async () => {
  await visit(300, 50);
  expect(screen.getByTestId('bell')).toHaveTextContent('unread 0');
});
it.each([
  ['before the page answered', 300, 50],
  ['just after the page answered', 5, 20],
])('Back %s, the write takes 80 ms: the bell is clear', async (_n, pageDelay, stay) => {
  await visit(pageDelay, stay, 80);
  expect(mockLog).toContain('mark_notifications_read');
  expect(mockUnread).toBe(0);
  // 10 s later on Home, nothing has read the count again
  await wait(10_000);
  expect(screen.getByTestId('bell')).toHaveTextContent('unread 0');
});
