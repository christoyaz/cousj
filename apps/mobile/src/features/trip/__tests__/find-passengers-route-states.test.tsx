// M28's route (05 §3.2 `(app)/trip/[tripId]/passengers.tsx`; B32 part M28-P3): the trip is read first, and the
// rate-limited pin search (08 §14.2) starts only for the trip's own driver. Another relation or a trip that is not
// the caller's goes to the trip page, which says what it is; a pin search that says not_found does the same.
import type { DriverTrip } from '@cousj/api-client';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { resetConnection, setConnection } from '../../../lib/connection';
import { FindPassengersRoute } from '../screens/FindPassengersRoute';
import type { PassengerPinsQuery } from '../usePassengerPins';
import type { TripQuery } from '../useTrip';

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
let mockTrip: TripQuery;
let mockPins: PassengerPinsQuery;
let mockFailure: { kind: 'gone' } | { kind: 'tripGone' } | null = null;
const mockInviteHook = jest.fn<undefined, [string]>();
const mockMarkInvited = jest.fn();
const mockDropPin = jest.fn();
const mockTripRefetch = jest.fn();
const mockPinsRefetch = jest.fn();
const mockPinsRead = jest.fn<undefined, [string]>();
const mockHref = jest.fn<undefined, [unknown]>();
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;

jest.mock('../useTrip', () => ({ useTrip: () => ({ query: mockTrip, refetch: mockTripRefetch }) }));
jest.mock('../usePassengerPins', () => ({
  usePassengerPins: (tripId: string) => {
    mockPinsRead(tripId);
    return {
      query: mockPins,
      refetch: mockPinsRefetch,
      markInvited: mockMarkInvited,
      dropPin: mockDropPin,
    };
  },
}));
jest.mock('../useInviteAction', () => ({
  useInviteAction: (tripId: string, rows: unknown) => {
    mockInviteHook(tripId);
    expect(rows).toEqual({ markInvited: mockMarkInvited, dropPin: mockDropPin });
    return {
      busy: false,
      late: null,
      failure: mockFailure,
      sent: null,
      invite: jest.fn(),
      confirmLate: jest.fn(),
      cancelLate: jest.fn(),
      clearSent: jest.fn(),
    };
  },
}));
jest.mock('../../../map', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    driverTripMap: () => ({
      parts: [],
      stops: [],
      campus: { at: { lat: 33.86, lng: 35.56 }, code: 'CST' },
    }),
    TripRouteMap: () => <View testID="trip-route-map" />,
  };
});
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({
    push: jest.fn(),
    back: mockBack,
    canGoBack: () => mockCanGoBack,
    replace: mockReplace,
  }),
  useLocalSearchParams: () => ({ tripId: TRIP }),
  Redirect: ({ href }: { href: unknown }) => {
    mockHref(href);
    return null;
  },
}));

const driver = {
  relation: 'driver',
  status: 'scheduled',
  id: TRIP,
  direction: 'to_campus',
  departureAt: '2026-12-21T05:30:00Z',
  campus: { id: 'c', code: 'CST', shortName: 'CST Mar Roukoz' },
  stops: [],
} as unknown as DriverTrip;

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
  mockTrip = { status: 'ready', trip: driver };
  mockPins = { status: 'ready', pins: [] };
  mockFailure = null;
});

// Proof (states-main 24 Dec): 05 §4.1 S-LOAD (M28, the trip read before the pins), and a way out (Back) when that read fails.
describe('M28 states', () => {
  it('shows a placeholder while the trip is read', async () => {
    mockTrip = { status: 'loading' };
    await renderWithI18n(<FindPassengersRoute />);
    expect(await screen.findByLabelText(/^Loading /, {}, { timeout: 1500 })).toBeOnTheScreen();
  });

  it('keeps a Back control while the trip is read and when the read failed', async () => {
    mockTrip = { status: 'loading' };
    const first = await renderWithI18n(<FindPassengersRoute />);
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeNull();
    await first.unmount();
    mockTrip = { status: 'error', error: { code: 'network', params: {} }, retrying: false };
    await renderWithI18n(<FindPassengersRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});

describe('M28 offline (05 §4.1 S-OFF)', () => {
  afterEach(() => resetConnection());

  it.each([
    ['the sheet', (): TripQuery => ({ status: 'ready', trip: driver })],
    ['the placeholder', (): TripQuery => ({ status: 'loading' })],
  ])('says it is offline on %s', async (_where, query) => {
    mockTrip = query();
    setConnection({ offline: true });
    await renderWithI18n(<FindPassengersRoute />);
    expect(
      screen.getByText(/^You're offline\./, { includeHiddenElements: true }),
    ).toBeOnTheScreen();
  });
});
