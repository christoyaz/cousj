// M23 and saved rides (B91; 05 M23): "Alert me about new matches" shows only when the saved rides answer (the
// feature is on), saves the shown search, and says how it went; and a saved ride's alert (/find/results?saved=)
// opens that ride's search. The calls are replaced here; fictitious places only.
import type { Campus, RpcResult, SavedSearch, SaveSearchInput } from '@cousj/api-client';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { currentSearch, forgetFind, startSearch, type FindSearch } from '../session';
import { ResultsRoute } from '../screens/ResultsRoute';

jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
    },
  }),
}));
let mockParams: { saved?: string } = {};
let mockRedirect: string | null = null;
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  Redirect: ({ href }: { href: string }) => {
    mockRedirect = href;
    return null;
  },
}));
jest.mock('../../../map', () => ({
  ...jest.requireActual<object>('../../../map'),
  TripRouteMap: () => null,
}));
jest.mock('../search-queries', () => ({
  useSearchTrips: () => ({ query: { status: 'ready', trips: [] }, retry: jest.fn() }),
}));

const mockList = jest.fn<Promise<RpcResult<SavedSearch[]>>, [unknown, AbortSignal]>();
const mockSave = jest.fn<Promise<RpcResult<SavedSearch>>, [unknown, SaveSearchInput]>();
const mockCampuses = jest.fn<Promise<RpcResult<Campus[]>>, [unknown, AbortSignal]>();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  listSavedSearches: (client: unknown, signal: AbortSignal) => mockList(client, signal),
  saveSearch: (client: unknown, input: SaveSearchInput) => mockSave(client, input),
  listCampuses: (client: unknown, signal: AbortSignal) => mockCampuses(client, signal),
}));

const SEARCH: FindSearch = {
  query: {
    direction: 'to_campus',
    campusId: 'c1',
    pin: { lat: 33.96512, lng: 35.61234 },
    localDate: '2026-12-21',
    localTime: '07:55',
  },
  campus: { shortName: 'CXA North Hill', code: 'CXA' },
  place: { label: 'Zouk Mosbeh, main road', lat: 33.96512, lng: 35.61234 },
};
const RIDE: SavedSearch = {
  id: 's1',
  campusId: 'c1',
  direction: 'to_campus',
  pin: { lat: 33.9, lng: 35.5 },
  pointLabel: 'Gemmayzeh',
  weekdays: 127,
  windowStart: '07:25',
  windowEnd: '07:55',
};
const CAMPUS = { id: 'c1', code: 'CXA', short_name: 'CXA North Hill' } as unknown as Campus;
const ok = <T,>(data: T): RpcResult<T> => ({ data, error: null });
const refused = (code: 'invalid_input' | 'limit_reached'): RpcResult<never> => ({
  data: null,
  error: { code, params: {}, hint: `errors.${code}` },
});
const ALERT = { name: 'Alert me about new matches' };

async function open() {
  await renderWithI18n(<ResultsRoute />);
  await act(async () => {});
}

beforeEach(() => {
  jest.clearAllMocks();
  forgetFind();
  mockParams = {};
  mockRedirect = null;
  mockList.mockResolvedValue(ok([]));
  mockCampuses.mockResolvedValue(ok([CAMPUS]));
});

describe('ResultsRoute, "Alert me about new matches" (M23)', () => {
  it('saves the shown search and says the member will be told', async () => {
    startSearch(SEARCH);
    mockSave.mockResolvedValue(ok(RIDE));
    await open();
    await fireEvent.press(screen.getByRole('button', ALERT));
    await act(async () => {});
    expect(mockSave).toHaveBeenCalledWith(expect.anything(), {
      campusId: 'c1',
      direction: 'to_campus',
      pin: SEARCH.query.pin,
      pointLabel: 'Zouk Mosbeh, main road',
      weekdays: 1,
      windowStart: '07:25',
      windowEnd: '07:55',
    });
    expect(screen.getByText("Saved. We'll tell you when a ride matches.")).toBeOnTheScreen();
  });

  it('at five saved rides, says to delete one', async () => {
    startSearch(SEARCH);
    mockSave.mockResolvedValue(refused('limit_reached'));
    await open();
    await fireEvent.press(screen.getByRole('button', ALERT));
    await act(async () => {});
    expect(
      screen.getByText('You already have 5 saved rides. Delete one to add another.'),
    ).toBeOnTheScreen();
  });

  it('a failed save says so', async () => {
    startSearch(SEARCH);
    mockSave.mockRejectedValue(new Error('offline'));
    await open();
    await fireEvent.press(screen.getByRole('button', ALERT));
    await act(async () => {});
    expect(screen.getByText("Couldn't save it. Try again.")).toBeOnTheScreen();
  });

  it('a second press while it saves sends nothing', async () => {
    jest.useFakeTimers();
    startSearch(SEARCH);
    mockSave.mockReturnValue(new Promise(() => {}));
    await open();
    const button = screen.getByRole('button', ALERT);
    await fireEvent.press(button);
    await fireEvent.press(button);
    expect(mockSave).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('is not offered while saved rides are off', async () => {
    startSearch(SEARCH);
    mockList.mockResolvedValue(refused('invalid_input'));
    await open();
    expect(screen.queryByRole('button', ALERT)).toBeNull();
    expect(screen.getByRole('button', { name: 'Post my request' })).toBeOnTheScreen();
  });
});

describe("ResultsRoute, a saved ride's alert (?saved=)", () => {
  it("shows that ride's search", async () => {
    mockParams = { saved: 's1' };
    mockList.mockResolvedValue(ok([RIDE]));
    await open();
    expect(currentSearch()?.query).toMatchObject({
      campusId: 'c1',
      direction: 'to_campus',
      pin: RIDE.pin,
      localTime: '07:55',
    });
    expect(currentSearch()?.place.label).toBe('Gemmayzeh');
    expect(mockRedirect).toBeNull();
  });

  it.each([
    ['a ride deleted since', ok<SavedSearch[]>([])],
    ['saved rides off', refused('invalid_input')],
  ])('goes to Where to for %s', async (_, answer) => {
    mockParams = { saved: 's1' };
    mockList.mockResolvedValue(answer);
    await open();
    expect(mockRedirect).toBe('/find');
  });
});
