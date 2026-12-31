// M23 wired (05 M23, S0-94; B30): the `(app)/find/results` route's screen. It reads the search M22 asked (the
// find session) through useSearchTrips (faked here), shows the rows in the server's order, keeps them for the trip
// page, and opens the trip or its driver's card by the trip id. With no search it goes back to M22.
import { fireEvent, screen, within } from '@testing-library/react-native';
import type { SearchTrip } from '@cousj/api-client';
import { renderWithI18n } from '../../../test/render';
import { forgetFind, prospectTrip, startSearch, type FindSearch } from '../session';
import { ResultsRoute } from '../screens/ResultsRoute';

const mockPush = jest.fn<undefined, [unknown]>();
const mockBack = jest.fn();
let mockPoints: unknown = { status: 'loading' };
jest.mock('../../campuses', () => ({ useCampusPoints: () => mockPoints }));
let mockRedirect: string | null = null;
let mockQuery: unknown = { status: 'loading' };
const mockAsked: unknown[] = [];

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
  useRouter: () => ({ push: mockPush, back: mockBack }),
  Redirect: ({ href }: { href: string }) => {
    mockRedirect = href;
    return null;
  },
}));
const mockMap = jest.fn<
  undefined,
  [{ data: Record<string, unknown>; sheetHeight?: number; topCover?: number }]
>();
jest.mock('../../../map', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...jest.requireActual<object>('../../../map'),
    TripRouteMap: (props: {
      data: Record<string, unknown>;
      sheetHeight?: number;
      topCover?: number;
    }) => {
      mockMap(props);
      return <View testID="trip-route-map" />;
    },
  };
});
const mockPost = jest.fn<Promise<unknown>, [string]>();
let mockSubmitting = false;
jest.mock('../usePostRequest', () => ({
  usePostRequest: () => ({ submitting: mockSubmitting, post: mockPost }),
}));
let mockWindowMin: number | null = null;
let mockWindowAttempt = 0;
jest.mock('../search-queries', () => ({
  useSearchWindowMin: (attempt: number) => {
    mockWindowAttempt = attempt;
    return mockWindowMin;
  },
  useSearchTrips: (query: unknown) => {
    mockAsked.push(query);
    return { query: mockQuery, retry: jest.fn() };
  },
}));

// The cost share of the listed trips (get_trip_prices): none unless a test sets one.
const mockPrices = jest.fn((...args: unknown[]) =>
  Promise.resolve({ data: [] as unknown[], error: null, args }),
);
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  getTripPrices: (_client: unknown, ids: unknown) => mockPrices(ids),
}));

const CAMPUS_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const SEARCH: FindSearch = {
  query: {
    direction: 'to_campus',
    campusId: CAMPUS_ID,
    pin: { lat: 33.96512, lng: 35.61234 },
    localDate: '2026-12-16',
    localTime: '07:55',
  },
  campus: { shortName: 'CXA North Hill', code: 'CXA' },
  place: { label: 'Zouk Mosbeh, main road', lat: 33.96512, lng: 35.61234 },
};

const trip = (id: string, name: [string, string], eta: string | null): SearchTrip => ({
  tripId: id,
  routeVersion: 1,
  direction: 'to_campus',
  campusId: CAMPUS_ID,
  departureAt: '2026-12-16T05:20:00+00:00',
  latestArrivalAt: '2026-12-16T05:55:00+00:00',
  seatsLeft: 2,
  homeLabel: 'Jounieh',
  seriesWeekdays: null,
  routeParts: ['wyzmEssnyE_@?'],
  driver: { firstName: name[0], lastName: name[1], verified: false },
  estDetourS: 60,
  timeDeltaS: 0,
  routeFraction: 0.4,
  estPickupEtaAt: eta,
  stops: [],
});
const FIRST = trip(
  '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e',
  ['Maya', 'Khoury'],
  '2026-12-16T05:41:00+00:00',
);
// No pickup estimate (no route duration): the card shows the departure as the pickup, 07:18 – 07:22.
const SECOND = trip('8b2e1d4f-6c3a-4d2b-8f9e-2a3b4c5d6e7f', ['Rami', 'Nassar'], null);

describe('ResultsRoute (M23 wired)', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockMap.mockClear();
    mockRedirect = null;
    mockAsked.length = 0;
    mockQuery = { status: 'loading' };
    mockPoints = { status: 'loading' };
    mockBack.mockClear();
    mockPost.mockReset();
    mockSubmitting = false;
    forgetFind();
  });

  it('goes back to M22 when there is no search', async () => {
    await renderWithI18n(<ResultsRoute />);
    expect(mockRedirect).toBe('/find');
    expect(mockAsked).toEqual([]);
  });

  it('puts each listed trip its cost share on its card (x3 §4.2)', async () => {
    startSearch(SEARCH);
    mockQuery = { status: 'ready', trips: [FIRST, SECOND], estimated: false };
    mockPrices.mockResolvedValueOnce({
      data: [
        {
          tripId: FIRST.tripId,
          state: 'priced',
          perSeatMinor: 165,
          perSeatLbp: 147000,
          lockedMinor: null,
          finalMinor: null,
        },
      ],
      error: null,
      args: [],
    });
    await renderWithI18n(<ResultsRoute />);
    expect(
      await screen.findByText('US$1.65 · drops if others join · about 147,000 LBP'),
    ).toBeOnTheScreen();
    expect(screen.getAllByText('Indicative amount: no payment in the app yet')).toHaveLength(1);
    expect(mockPrices).toHaveBeenCalledWith([FIRST.tripId, SECOND.tripId]);
    // The card is a button with one name: the amount and the note are in it (05 §11, WCAG 2.5.3).
    expect(
      screen.getByRole('button', {
        name: /US\$1\.65 · drops if others join · about 147,000 LBP\. Indicative amount: no payment in the app yet\./u,
      }),
    ).toBeOnTheScreen();
  });

  it('says no drop on a card whose last seat is the one looked at', async () => {
    startSearch(SEARCH);
    mockQuery = { status: 'ready', trips: [{ ...FIRST, seatsLeft: 1 }], estimated: false };
    mockPrices.mockResolvedValueOnce({
      data: [
        {
          tripId: FIRST.tripId,
          state: 'priced',
          perSeatMinor: 165,
          perSeatLbp: null,
          lockedMinor: null,
          finalMinor: null,
        },
      ],
      error: null,
      args: [],
    });
    await renderWithI18n(<ResultsRoute />);
    // One match opens at peek, its driver row only: the card and its price show from half up.
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('US$1.65')).toBeOnTheScreen();
  });

  it('asks the search M22 kept, and shows the loading rows while it runs', async () => {
    startSearch(SEARCH);
    await renderWithI18n(<ResultsRoute />);
    expect(mockAsked[0]).toEqual(SEARCH.query);
    expect(
      await screen.findByLabelText('Loading drivers to CXA North Hill', {}, { timeout: 1000 }),
    ).toBeOnTheScreen();
  });

  it.each([
    [true, true],
    [undefined, false],
  ])(
    'says the detours are estimates only when the search answer does (%s)',
    async (estimated, shown) => {
      startSearch(SEARCH);
      mockQuery = { status: 'ready', trips: [FIRST], estimated };
      await renderWithI18n(<ResultsRoute />);
      expect(screen.queryByText('Detour estimated') !== null).toBe(shown);
    },
  );

  it("shows the rows in the server's order, keeps them for the trip page, and opens the trip or its driver", async () => {
    startSearch(SEARCH);
    mockQuery = { status: 'ready', trips: [FIRST, SECOND] };
    await renderWithI18n(<ResultsRoute />);
    expect(
      screen.getByRole('header', { name: '2 drivers going to CXA North Hill' }),
    ).toBeOnTheScreen();
    const cards = screen
      .getAllByRole('button')
      .map((b) => String(b.props.accessibilityLabel))
      .filter((name) => name.startsWith('Pickup between'));
    expect(cards).toEqual([
      'Pickup between 07:39 and 07:43, arrives by 07:55 at CXA North Hill.',
      'Pickup between 07:18 and 07:22, arrives by 07:55 at CXA North Hill.',
    ]);
    expect(prospectTrip(SECOND.tripId.toUpperCase())?.trip.driver.firstName).toBe('Rami');
    expect(prospectTrip(FIRST.tripId)?.place.label).toBe('Zouk Mosbeh, main road');
    await fireEvent.press(screen.getByRole('button', { name: cards[1] }));
    await fireEvent.press(screen.getByRole('button', { name: 'Maya Khoury, 2 seats left' }));
    expect(mockPush.mock.calls).toEqual([
      [{ pathname: '/trip/[tripId]', params: { tripId: SECOND.tripId } }],
      [{ pathname: '/trip/[tripId]', params: { tripId: FIRST.tripId, show: 'driver' } }],
    ]);
  });

  // Review (Tue 15 Dec 2026): a row is read in the asked direction; a to-campus row with no promise is not shown
  // as a departure from the campus.
  it('drops a to-campus row that has no promise', async () => {
    startSearch(SEARCH);
    mockQuery = { status: 'ready', trips: [FIRST, { ...SECOND, latestArrivalAt: null }] };
    await renderWithI18n(<ResultsRoute />);
    expect(
      screen.getByRole('header', { name: '1 driver going to CXA North Hill' }),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/Leaves/)).toBeNull();
  });

  it('draws the best match’s line with my searched point behind the results (JD1)', async () => {
    startSearch(SEARCH);
    const ends = [
      { type: 'end', seq: 0, kind: 'origin', label: 'Home', point: { lat: 33.98, lng: 35.62 } },
      { type: 'end', seq: 9, kind: 'destination', label: 'CXA', point: { lat: 33.87, lng: 35.56 } },
    ] as const;
    mockQuery = { status: 'ready', trips: [{ ...FIRST, stops: ends }, SECOND] };
    await renderWithI18n(<ResultsRoute />);
    expect(screen.getByTestId('trip-route-map')).toBeOnTheScreen();
    expect(mockMap.mock.lastCall?.[0].data).toMatchObject({
      myStop: { lat: 33.96512, lng: 35.61234 },
      departure: { lat: 33.98, lng: 35.62 },
      campus: { at: { lat: 33.87, lng: 35.56 }, code: 'CXA' },
    });
    expect((mockMap.mock.lastCall?.[0].data.parts as unknown[]).length).toBe(1);
  });

  it('keeps the map when no driver matches, with my point and the campus (S0-94)', async () => {
    startSearch(SEARCH);
    mockPoints = {
      status: 'ready',
      points: [{ id: CAMPUS_ID, code: 'CXA', shortName: 'CXA', at: { lat: 33.87, lng: 35.56 } }],
    };
    mockQuery = { status: 'ready', trips: [] };
    await renderWithI18n(<ResultsRoute />);
    expect(mockMap.mock.lastCall?.[0].data).toMatchObject({
      myStop: { lat: 33.96512, lng: 35.61234 },
      campus: { at: { lat: 33.87, lng: 35.56 }, code: 'CXA' },
    });
  });

  it('has no title bar: a round Back floats over the map (the M23 board)', async () => {
    startSearch(SEARCH);
    mockPoints = {
      status: 'ready',
      points: [{ id: CAMPUS_ID, code: 'CXA', shortName: 'CXA', at: { lat: 33.87, lng: 35.56 } }],
    };
    mockQuery = { status: 'ready', trips: [] };
    await renderWithI18n(<ResultsRoute />);
    expect(screen.queryByRole('header', { name: 'Where to?' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockBack).toHaveBeenCalled();
    // The camera keeps the trip below the Back: its 48 dp and the gap above it.
    expect(mockMap.mock.lastCall?.[0].topCover).toBeGreaterThanOrEqual(56);
  });

  it('gives each other row a grey chip with its pickup estimate, never the start time', async () => {
    startSearch(SEARCH);
    const ends = [
      { type: 'end', seq: 0, kind: 'origin', label: 'Home', point: { lat: 33.98, lng: 35.62 } },
      { type: 'end', seq: 9, kind: 'destination', label: 'CXA', point: { lat: 33.87, lng: 35.56 } },
    ] as const;
    const third = trip(
      '9c3f2e5a-7d4b-4e3c-9a0f-3b4c5d6e7f80',
      ['Lea', 'Saad'],
      '2026-12-16T05:24:00+00:00',
    );
    mockQuery = {
      status: 'ready',
      trips: [FIRST, SECOND, third].map((t) => ({ ...t, stops: ends })),
    };
    await renderWithI18n(<ResultsRoute />);
    const others = mockMap.mock.lastCall?.[0].data.others as { text?: string }[];
    expect(others.map((o) => o.text)).toEqual([undefined, 'Pickup 07:24']);
  });

  it('tells the map the height the sheet rests at, so the markers stay in the open part', async () => {
    startSearch(SEARCH);
    const ends = [
      { type: 'end', seq: 0, kind: 'origin', label: 'Home', point: { lat: 33.98, lng: 35.62 } },
      { type: 'end', seq: 9, kind: 'destination', label: 'CXA', point: { lat: 33.87, lng: 35.56 } },
    ] as const;
    mockQuery = { status: 'ready', trips: [{ ...FIRST, stops: ends }, SECOND] };
    await renderWithI18n(<ResultsRoute />);
    expect(mockMap.mock.lastCall?.[0].sheetHeight).toBeGreaterThan(0);
  });

  it("shows the server's error with Try again", async () => {
    startSearch(SEARCH);
    mockQuery = { status: 'error', error: { code: 'rate_limited', params: {} }, retrying: false };
    await renderWithI18n(<ResultsRoute />);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
  });

  it('the search error has Get help, which opens M67 (B26)', async () => {
    startSearch(SEARCH);
    mockQuery = { status: 'error', error: { code: 'rate_limited', params: {} }, retrying: false };
    await renderWithI18n(<ResultsRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockPush).toHaveBeenLastCalledWith('/help');
  });

  it('draws Post my request in the bar, also with no match, and opens M24 over the results (B32)', async () => {
    startSearch(SEARCH);
    mockQuery = { status: 'ready', trips: [] };
    await renderWithI18n(<ResultsRoute />);
    expect(screen.getByText(/No driver matches yet/)).toBeOnTheScreen();
    expect(screen.queryByTestId('find.post.submit')).toBeNull();
    await fireEvent.press(screen.getByTestId('results.action-primary'));
    expect(await screen.findByTestId('find.post.submit')).toBeOnTheScreen();
    const summary = within(screen.getByTestId('find.post.summary'));
    expect(summary.getByText('Zouk Mosbeh, main road')).toBeOnTheScreen();
    expect(summary.getByText('CXA North Hill')).toBeOnTheScreen();
  });

  it('posts the note, closes the sheet and says "Request posted" while the member stays on M23', async () => {
    startSearch(SEARCH);
    mockQuery = { status: 'ready', trips: [FIRST] };
    mockPost.mockResolvedValue({ ok: true, id: 'p', expiresAt: '2026-12-16T05:45:00+00:00' });
    await renderWithI18n(<ResultsRoute />);
    await fireEvent.press(screen.getByTestId('results.action-primary'));
    await fireEvent.changeText(
      await screen.findByLabelText('Note to drivers (optional)'),
      'By the pharmacy.',
    );
    await fireEvent.press(screen.getByTestId('find.post.submit'));
    expect(mockPost).toHaveBeenCalledWith('By the pharmacy.');
    expect(await screen.findByText('Request posted')).toBeOnTheScreen();
    expect(screen.queryByTestId('find.post.submit')).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("words the horizon refusal for a passenger, not with the driver's sentence", async () => {
    startSearch(SEARCH);
    mockQuery = {
      status: 'error',
      error: { code: 'horizon_exceeded', params: { rule: 'horizon', days: 7 } },
      retrying: false,
    };
    await renderWithI18n(<ResultsRoute />);
    expect(screen.getByText('Choose a time within the next 7 days.')).toBeOnTheScreen();
    expect(screen.queryByText(/published/)).toBeNull();
  });

  it('words a horizon refusal of Post my request for a passenger too', async () => {
    startSearch(SEARCH);
    mockQuery = { status: 'ready', trips: [FIRST] };
    mockPost.mockResolvedValue({
      ok: false,
      error: { code: 'horizon_exceeded', params: { rule: 'horizon', days: 7 } },
    });
    await renderWithI18n(<ResultsRoute />);
    await fireEvent.press(screen.getByTestId('results.action-primary'));
    await fireEvent.press(await screen.findByTestId('find.post.submit'));
    expect(await screen.findByText('Choose a time within the next 7 days.')).toBeOnTheScreen();
  });

  it('keeps the sheet open and shows the refusal when the post fails', async () => {
    startSearch(SEARCH);
    mockQuery = { status: 'ready', trips: [FIRST] };
    mockPost.mockResolvedValue({ ok: false, error: { code: 'too_late', params: {} } });
    await renderWithI18n(<ResultsRoute />);
    await fireEvent.press(screen.getByTestId('results.action-primary'));
    await fireEvent.press(await screen.findByTestId('find.post.submit'));
    expect(await screen.findByText('The time to do this has passed.')).toBeOnTheScreen();
    expect(screen.getByTestId('find.post.submit')).toBeOnTheScreen();
    expect(screen.queryByText('Request posted')).toBeNull();
  });

  it('names the two pin limits in words, not "too many actions in a minute"', async () => {
    startSearch(SEARCH);
    mockQuery = { status: 'ready', trips: [FIRST] };
    mockPost.mockResolvedValueOnce({
      ok: false,
      error: { code: 'rate_limited', params: { limit: 'pin.max_open_per_passenger', max: 3 } },
    });
    mockPost.mockResolvedValueOnce({
      ok: false,
      error: { code: 'rate_limited', params: { limit: 10, retry_after_s: 3600 } },
    });
    await renderWithI18n(<ResultsRoute />);
    await fireEvent.press(screen.getByTestId('results.action-primary'));
    await fireEvent.press(await screen.findByTestId('find.post.submit'));
    expect(
      await screen.findByText('You have too many open requests. Remove one in Requests first.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('find.post.submit'));
    expect(
      await screen.findByText('You have posted too many requests today. Try again tomorrow.'),
    ).toBeOnTheScreen();
  });
});

it('closes Post my request from its Close button', async () => {
  startSearch(SEARCH);
  mockQuery = { status: 'ready', trips: [FIRST] };
  await renderWithI18n(<ResultsRoute />);
  await fireEvent.press(screen.getByTestId('results.action-primary'));
  await fireEvent.press(await screen.findByRole('button', { name: 'Close' }));
  expect(screen.queryByTestId('find.post.submit')).toBeNull();
});

// 04 §2.5: the page names the window the server searched, not a fixed one.
describe('ResultsRoute, the searched window', () => {
  it.each([
    [null, /between 07:25 and 08:25/],
    [45, /between 07:10 and 08:40/],
  ])('says the window of %j minutes in the empty line', async (minutes, range) => {
    mockWindowMin = minutes;
    mockQuery = { status: 'ready', trips: [] };
    startSearch(SEARCH);
    await renderWithI18n(<ResultsRoute />);
    expect(screen.getByLabelText(range)).toBeOnTheScreen();
    mockWindowMin = null;
  });

  it('reads the window again with Try again', async () => {
    mockQuery = { status: 'error', error: { code: 'network', params: {} }, retrying: false };
    startSearch(SEARCH);
    await renderWithI18n(<ResultsRoute />);
    expect(mockWindowAttempt).toBe(0);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockWindowAttempt).toBe(1);
  });
});
