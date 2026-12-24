// M23 wired (05 M23, S0-94; B30): the `(app)/find/results` route's screen. It reads the search M22 asked (the
// find session) through useSearchTrips (faked here), shows the rows in the server's order, keeps them for the trip
// page, and opens the trip or its driver's card by the trip id. With no search it goes back to M22.
import { act, fireEvent, screen } from '@testing-library/react-native';
import type { SearchTrip } from '@cousj/api-client';
import { renderWithI18n } from '../../../test/render';
import { startSearch, type FindSearch } from '../session';
import { ResultsRoute } from '../screens/ResultsRoute';

const mockPush = jest.fn<undefined, [unknown]>();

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
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  Redirect: () => null,
}));
const mockMap = jest.fn<undefined, [{ data: Record<string, unknown>; sheetHeight?: number }]>();
jest.mock('../../../map', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...jest.requireActual<object>('../../../map'),
    TripRouteMap: (props: { data: Record<string, unknown>; sheetHeight?: number }) => {
      mockMap(props);
      return <View testID="trip-route-map" />;
    },
  };
});
const mockPost = jest.fn<Promise<unknown>, [string]>();
const mockSubmitting = false;
jest.mock('../usePostRequest', () => ({
  usePostRequest: () => ({ submitting: mockSubmitting, post: mockPost }),
}));
jest.mock('../search-queries', () => ({
  useSearchWindowMin: () => undefined,
  useSearchTrips: (query: unknown) => {
    mockAsked.push(query);
    return { query: mockQuery, retry: jest.fn() };
  },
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

describe('second check of 24 Dec: M23', () => {
  it('a campus closed since the search is not called a trip', async () => {
    startSearch(SEARCH);
    mockQuery = {
      status: 'error',
      error: { code: 'not_found', params: { field: 'campus_id' } },
      retrying: false,
    };
    await renderWithI18n(<ResultsRoute />);
    expect(screen.queryByText("This trip isn't available.")).toBeNull();
    expect(
      screen.getByText("This campus isn't open right now. Choose another one."),
    ).toBeOnTheScreen();
  });
  it('Post my request for a closed campus is not told a trip is gone', async () => {
    startSearch(SEARCH);
    mockQuery = { status: 'ready', trips: [FIRST] };
    mockPost.mockResolvedValue({
      ok: false,
      error: { code: 'not_found', params: { field: 'campus_id' } },
    });
    await renderWithI18n(<ResultsRoute />);
    await fireEvent.press(screen.getByTestId('results.action-primary'));
    await fireEvent.press(screen.getByTestId('find.post.submit'));
    await act(async () => Promise.resolve());
    expect(mockPost).toHaveBeenCalled();
    expect(screen.queryByText("This trip isn't available.")).toBeNull();
    expect(
      screen.getByText("This campus isn't open right now. Choose another one."),
    ).toBeOnTheScreen();
  });
});
