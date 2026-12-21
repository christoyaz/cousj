// M28's route (05 §3.2 `(app)/trip/[tripId]/passengers.tsx`; B32 part M28-P3): the trip is read first, and the
// rate-limited pin search (08 §14.2) starts only for the trip's own driver. Another relation or a trip that is not
// the caller's goes to the trip page, which says what it is; a pin search that says not_found does the same.
import type { DriverTrip } from '@cousj/api-client';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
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

describe('FindPassengersRoute', () => {
  it('reads the pins of the driver’s own trip and draws the sheet', async () => {
    await renderWithI18n(<FindPassengersRoute />);
    expect(mockPinsRead).toHaveBeenCalledWith(TRIP);
    expect(screen.getByText(/Nobody is looking along your route/)).toBeOnTheScreen();
  });

  it('starts no pin search while the trip is read, or when the trip is not the caller’s', async () => {
    mockTrip = { status: 'loading' };
    const { rerender } = await renderWithI18n(<FindPassengersRoute />);
    mockTrip = { status: 'notFound' };
    await rerender(<FindPassengersRoute />);
    mockTrip = { status: 'ready', trip: { ...driver, relation: 'passenger' } as never };
    await rerender(<FindPassengersRoute />);
    expect(mockPinsRead).not.toHaveBeenCalled();
    expect(mockHref).toHaveBeenCalledWith(`/trip/${TRIP}`);
  });

  it('wires the invite action to the trip, the marking and the dropping of rows', async () => {
    await renderWithI18n(<FindPassengersRoute />);
    expect(mockInviteHook).toHaveBeenCalledWith(TRIP);
  });

  it('goes to the trip page when an invite finds the trip itself gone, not for a gone request', async () => {
    mockFailure = { kind: 'gone' };
    const first = await renderWithI18n(<FindPassengersRoute />);
    expect(mockHref).not.toHaveBeenCalled();
    await first.unmount();
    mockFailure = { kind: 'tripGone' };
    await renderWithI18n(<FindPassengersRoute />);
    expect(mockHref).toHaveBeenCalledWith(`/trip/${TRIP}`);
  });

  it('goes to the trip page when the pin search says the trip is not the caller’s', async () => {
    mockPins = { status: 'notFound' };
    await renderWithI18n(<FindPassengersRoute />);
    expect(mockHref).toHaveBeenCalledWith(`/trip/${TRIP}`);
  });

  it('shows a failed trip read with Try again, which reads the trip and not the pins', async () => {
    mockTrip = { status: 'error', error: { code: 'network', params: {} }, retrying: false };
    await renderWithI18n(<FindPassengersRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockTripRefetch).toHaveBeenCalledTimes(1);
    expect(mockPinsRefetch).not.toHaveBeenCalled();
    expect(mockPinsRead).not.toHaveBeenCalled();
  });

  it('reads the pins again only on Try again of a failed pin read', async () => {
    mockPins = { status: 'error', error: { code: 'network', params: {} }, retrying: false };
    await renderWithI18n(<FindPassengersRoute />);
    expect(mockPinsRefetch).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockPinsRefetch).toHaveBeenCalledTimes(1);
  });

  it('goes back with the router', async () => {
    await renderWithI18n(<FindPassengersRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back to my trip' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('opens the trip page when there is nothing to go back to (a deep link)', async () => {
    mockCanGoBack = false;
    await renderWithI18n(<FindPassengersRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back to my trip' }));
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith(`/trip/${TRIP}`);
  });

  it('starts no pin search for a trip that is no longer scheduled', async () => {
    mockTrip = { status: 'ready', trip: { ...driver, status: 'cancelled' } as never };
    await renderWithI18n(<FindPassengersRoute />);
    expect(mockPinsRead).not.toHaveBeenCalled();
    expect(mockHref).toHaveBeenCalledWith(`/trip/${TRIP}`);
  });
});
