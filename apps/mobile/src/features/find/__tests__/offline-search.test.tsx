// M22 wired (05 M22, S0-90; B30): the `(app)/find` route's screen. The campuses and the Recent rows come from their
// hooks (faked here); a campus given by the route is chosen already; the place row pushes M17 with the purpose,
// the direction and the campus, and the point M17 confirmed (lib/pin-result.ts) is taken when M22 is focused
// again; Search keeps the search in the find session and pushes the results. Nothing calls the server on its own.
import { screen } from '@testing-library/react-native';
import type { Campus } from '@cousj/api-client';

import { renderWithI18n } from '../../../test/render';

import { resetConnection, setConnection } from '../../../lib/connection';
import { FindRoute } from '../screens/FindRoute';

const mockPush = jest.fn<undefined, [unknown]>();
const mockBack = jest.fn<undefined, []>();
let mockParams: Record<string, string> = {};

// The find session listens for a sign-out on the app's client: a client with only that.
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
    },
  }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: jest.fn(),
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
}));

const CAMPUSES: Campus[] = [
  {
    id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
    code: 'CXA',
    short_name: 'CXA North Hill',
    name: 'Health Sciences Campus',
    aliases: [],
    address: 'North Hill, Rue des Pins',
    sort: 1,
  },
];
const CXA = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

let mockCampuses: unknown = { status: 'ready', campuses: CAMPUSES };
jest.mock('../../campuses', () => ({
  useActiveCampuses: () => ({ query: mockCampuses, retry: jest.fn() }),
}));
// The newest recent pin (get_my_recent_pins), as the hook gives it: null while loading, on failure and with none.
const mockPickup: { label: string; lat: number; lng: number } | null = null;
jest.mock('../search-queries', () => ({
  useRecentCampuses: () => ({ query: { status: 'ready', campuses: [] }, retry: jest.fn() }),
  useRecentPickup: () => mockPickup,
}));

// 05 §4.1 S-OFF and S0-88 ("Search ... greyed there with their reason") on M22.
describe('M22 offline', () => {
  it('says it is offline', async () => {
    mockParams = { campus: CXA };
    setConnection({ offline: true });
    await renderWithI18n(<FindRoute />);
    expect(screen.queryByText(/^You're offline\./)).not.toBeNull();
    resetConnection();
  });

  it('claims nothing was loaded when the campus read failed', async () => {
    mockCampuses = { status: 'error', error: { code: 'network', params: {} }, retrying: false };
    setConnection({ offline: true, lastLoadedAt: Date.parse('2026-12-24T05:12:00Z') });
    await renderWithI18n(<FindRoute />);
    expect(screen.getByText("You're offline.")).toBeOnTheScreen();
    resetConnection();
  });
});
