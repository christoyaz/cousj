// M23 and saved rides (B91; 05 M23): "Alert me about new matches" shows only when the saved rides answer (the
// feature is on), saves the shown search, and says how it went; and a saved ride's alert (/find/results?saved=)
// opens that ride's search. The calls are replaced here; fictitious places only.
import type {
  Campus,
  RpcResult,
  SavedSearch,
  SaveSearchInput,
  SearchTrip,
} from '@cousj/api-client';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { renderWithI18n } from '../../../test/render';
import {
  currentSearch,
  forgetFind,
  prospectTrip,
  rememberResults,
  startSearch,
  type FindSearch,
} from '../session';
import { ResultsRoute } from '../screens/ResultsRoute';
import { beirutDate } from '../../publish';

jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
    },
  }),
}));
let mockParams: { saved?: string; at?: string } = {};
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
const mockAsked: { localTime: string; campusId: string; pin: unknown }[] = [];
let mockTrips: SearchTrip[] = [];
jest.mock('../search-queries', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    useSearchWindowMin: () => undefined,
    // As the real read: loading first, the rows only after a promise.
    useSearchTrips: (query: { localTime: string; campusId: string; pin: unknown }) => {
      mockAsked.push(query);
      const [answer, setAnswer] = React.useState<unknown>({ status: 'loading' });
      React.useEffect(() => {
        void Promise.resolve().then(() => setAnswer({ status: 'ready', trips: mockTrips }));
      }, []);
      return { query: answer, retry: jest.fn() };
    },
  };
});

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
const row = (tripId: string): SearchTrip => ({
  tripId,
  routeVersion: 1,
  direction: 'to_campus',
  campusId: 'c1',
  departureAt: '2026-12-21T05:20:00+00:00',
  latestArrivalAt: '2026-12-21T05:55:00+00:00',
  seatsLeft: 2,
  homeLabel: 'Jounieh',
  seriesWeekdays: null,
  routeParts: ['wyzmEssnyE_@?'],
  driver: { firstName: 'Maya', lastName: 'Khoury', verified: false },
  estDetourS: 60,
  timeDeltaS: 0,
  routeFraction: 0.4,
  estPickupEtaAt: null,
  stops: [],
});
const ok = <T,>(data: T): RpcResult<T> => ({ data, error: null });
const NOT_THROUGH: RpcResult<never> = {
  data: null,
  error: { code: 'unknown', params: {}, hint: null },
};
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
  mockAsked.length = 0;
  mockTrips = [];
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
    expect(
      screen.getByText("Saved. We'll tell you about rides arriving by 07:55 on Mondays."),
    ).toBeOnTheScreen();
  });

  it('from a campus, says the times it will watch', async () => {
    startSearch({ ...SEARCH, query: { ...SEARCH.query, direction: 'from_campus' } });
    mockSave.mockResolvedValue(ok(RIDE));
    await open();
    await fireEvent.press(screen.getByRole('button', ALERT));
    await act(async () => {});
    expect(
      screen.getByText(
        "Saved. We'll tell you about rides leaving between 07:25 and 08:25 on Mondays.",
      ),
    ).toBeOnTheScreen();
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
    expect(mockRedirect).toBeNull();
    expect(mockAsked.at(-1)).toMatchObject({
      campusId: 'c1',
      direction: 'to_campus',
      pin: RIDE.pin,
      localTime: '07:55',
    });
  });

  it('searches the day of the trip the alert named', async () => {
    const departure = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    mockParams = { saved: 's1', at: departure.toISOString().replace(/\.\d{3}Z$/u, 'Z') };
    mockList.mockResolvedValue(ok([RIDE]));
    await open();
    expect(mockAsked.at(-1)).toMatchObject({ localDate: beirutDate(departure) });
  });

  it("the alert's rows carry its own point, and closing it gives the page under it back", async () => {
    startSearch(SEARCH);
    const under = currentSearch();
    if (under === null) throw new Error('no search');
    rememberResults(under, [row('t-both'), row('t-under')]);
    mockParams = { saved: 's1' };
    mockList.mockResolvedValue(ok([RIDE]));
    mockTrips = [row('t-both'), row('t-alert')];
    const view = await renderWithI18n(<ResultsRoute />);
    await act(async () => {});
    expect(prospectTrip('t-both')?.place.label).toBe('Gemmayzeh');
    expect(prospectTrip('t-alert')?.place.label).toBe('Gemmayzeh');
    expect(prospectTrip('t-under')?.place.label).toBe('Zouk Mosbeh, main road');
    expect(currentSearch()).toBe(under);
    await view.unmount();
    expect(prospectTrip('t-both')?.place.label).toBe('Zouk Mosbeh, main road');
    expect(prospectTrip('t-alert')).toBeNull();
  });

  it('rows of the page under it that answer after the alert opened are kept too', async () => {
    startSearch(SEARCH);
    const under = currentSearch();
    if (under === null) throw new Error('no search');
    mockParams = { saved: 's1' };
    mockList.mockResolvedValue(ok([RIDE]));
    await open();
    rememberResults(under, [row('t-under')]);
    expect(prospectTrip('t-under')?.place.label).toBe('Zouk Mosbeh, main road');
  });

  it('a second alert on the same page shows its own ride', async () => {
    mockList.mockResolvedValue(
      ok([RIDE, { ...RIDE, id: 's2', pointLabel: 'Jal el Dib', pin: { lat: 33.91, lng: 35.58 } }]),
    );
    mockParams = { saved: 's1' };
    let again = () => {};
    function Page() {
      const [, setTick] = useState(0);
      again = () => setTick((tick) => tick + 1);
      return <ResultsRoute />;
    }
    await renderWithI18n(<Page />);
    await act(async () => {});
    mockParams = { saved: 's2' };
    await act(() => Promise.resolve(again()));
    await act(async () => {});
    expect(mockAsked.at(-1)).toMatchObject({ pin: { lat: 33.91, lng: 35.58 } });
  });

  it('goes to Where to when the campus has closed', async () => {
    mockParams = { saved: 's1' };
    mockList.mockResolvedValue(ok([RIDE]));
    mockCampuses.mockResolvedValue(ok([]));
    await open();
    expect(mockRedirect).toBe('/find');
  });

  it.each(['saved rides', 'campuses'])(
    'offers Try again when the %s read does not get through, then opens the search',
    async (read) => {
      mockParams = { saved: 's1' };
      mockList.mockResolvedValue(ok([RIDE]));
      if (read === 'campuses') mockCampuses.mockResolvedValueOnce(NOT_THROUGH);
      else mockList.mockResolvedValueOnce(NOT_THROUGH);
      const before = mockAsked.length;
      await open();
      expect(mockRedirect).toBeNull();
      expect(mockAsked).toHaveLength(before);
      await act(() =>
        Promise.resolve(fireEvent.press(screen.getByRole('button', { name: 'Try again' }))),
      );
      await act(async () => {});
      expect(mockAsked.at(-1)).toMatchObject({ campusId: 'c1', pin: RIDE.pin });
    },
  );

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
