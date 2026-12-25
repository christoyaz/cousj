// M43 (05): a row's second line names the campus by its code from the campuses table (03 §3.20).
import { screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { InboxRoute } from '../index';

const CST = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const mockCampus = {
  id: CST,
  code: 'CST',
  name: 'CST',
  short_name: 'CST Mar Roukoz',
  aliases: [],
  address: 'x',
  sort: 1,
};
const mockReplies: Record<string, unknown> = {};
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-router', () => ({
  ...jest.requireActual<Record<string, unknown>>('expo-router'),
  useRouter: () => ({
    push: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
    canGoBack: () => true,
  }),
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            abortSignal: () => Promise.resolve({ data: [mockCampus], error: null, status: 200 }),
          }),
        }),
      }),
    }),
    rpc: (name: string) => ({
      abortSignal: () => Promise.resolve({ data: mockReplies[name], error: null, status: 200 }),
    }),
  }),
}));

it('gives a reminder row its second line, with the campus code from the campuses table', async () => {
  mockReplies['mark_notifications_read'] = 1;
  mockReplies['list_notifications'] = {
    has_more: false,
    notifications: [
      {
        id: '00000000-0000-4000-8000-000000000001',
        type: 'reminder.t60',
        ctx: {
          trip_id: '3c5e7a9b-1d2f-4a6b-8c9d-0e1f2a3b4c5d',
          booking_id: '7b9d1f3a-5c7e-4a9b-8d1f-3a5c7e9b1d2f',
          campus_id: CST,
          direction: 'from_campus',
          departure_at: '2026-12-24T15:30:00Z',
          pickup_at: '2026-12-24T15:30:00Z',
          role: 'passenger',
          driver_name: 'Karim Haddad',
        },
        deep_link: null,
        created_at: new Date(Date.now() - 60_000).toISOString(),
        read_at: null,
      },
    ],
  };
  await renderWithI18n(<InboxRoute />);
  await screen.findByRole('button', { name: /60 minutes|hour|ride/i });
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /CST.*Karim Haddad/ })).toBeOnTheScreen(),
  );
});
