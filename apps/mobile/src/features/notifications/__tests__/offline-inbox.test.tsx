import { resetConnection, setConnection } from '../../../lib/connection';
// M43's route (05 M43, §3.2 `(app)/notifications`; B25): it reads the newest page with useInbox, hands the rows
// to the pure InboxScreen under the bar (Back and the title), marks everything read once they show, and
// navigates where a tapped row leads (notificationRoute, 05 §11), or shows M68 for a row that leads nowhere
// valid. A failed read is the error state with Try again and Get help (M67). The client is a fake of the
// api-client's interfaces; the ids are fixtures.
import { screen } from '@testing-library/react-native';

import { renderWithI18n } from '../../../test/render';
import { InboxRoute } from '../index';

type Answer = { data: unknown; error: unknown; status: number };

const mockRouter = {
  push: jest.fn(),
  back: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(() => true),
};
const mockReplies: Record<string, (Answer | Promise<Answer>)[]> = {};
const mockCalls: { name: string; args: unknown; signal: AbortSignal }[] = [];

// M68 comes from the boot feature, whose gate reaches AsyncStorage: its Jest stand-in, as router.test.tsx uses.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-router', () => ({
  ...jest.requireActual<Record<string, unknown>>('expo-router'),
  useRouter: () => mockRouter,
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        mockCalls.push({ name, args, signal });
        const reply = mockReplies[name]?.shift();
        return reply === undefined
          ? Promise.reject(new Error(`unexpected ${name}`))
          : Promise.resolve(reply);
      },
    }),
  }),
}));

const REQUEST = '7b9d1f3a-5c7e-4a9b-8d1f-3a5c7e9b1d2f';

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });

const row = (id: string, ctx: Record<string, unknown>, readAt: string | null = null) => ({
  id,
  type: 'request.created',
  ctx,
  deep_link: null,
  created_at: new Date(Date.now() - 60_000).toISOString(),
  read_at: readAt,
});
const page = (notifications: unknown[]) => ok({ notifications, has_more: false });

beforeEach(() => {
  jest.clearAllMocks();
  mockCalls.length = 0;
  for (const name of Object.keys(mockReplies)) delete mockReplies[name];
  mockRouter.canGoBack.mockReturnValue(true);
});

afterEach(() => resetConnection());

describe('offline: M43 offline', () => {
  it('shows the offline strip over the loaded rows (05 §4.1 S-OFF)', async () => {
    mockReplies['list_notifications'] = [
      page([
        row('00000000-0000-4000-8000-000000000001', {
          member_name: 'Maya Khoury',
          request_id: REQUEST,
        }),
      ]),
    ];
    mockReplies['mark_notifications_read'] = [ok(1)];
    setConnection({ offline: true });
    await renderWithI18n(<InboxRoute />);
    await screen.findByRole('button', { name: /Maya Khoury asks for a seat/ });
    expect(screen.queryByText(/You're offline/)).not.toBeNull();
  });
});
