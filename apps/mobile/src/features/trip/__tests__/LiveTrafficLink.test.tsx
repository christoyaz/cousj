// The See live traffic button on the driver's trip day (05 M36): Google Maps with its traffic layer, centred on the
// trip's own campus and never on a member's stop. The passenger's side is in PassengerDayRoute.test.tsx. Fictitious
// data only.
import type { DriverTrip, TripStop } from '@cousj/api-client';
import { fireEvent, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { TripDayScreen } from '../screens/TripDayScreen';
import type { TripDayActions } from '../useTripDayActions';

jest.mock('../../../map', () => ({ RouteMap: () => null }));
jest.mock('../useContestWindow', () => ({ useContestWindow: () => 1440 }));
// features.live_traffic: the extra's switch, off as shipped.
let mockFlag: 'loading' | 'on' | 'off' | 'error' = 'on';
jest.mock('../../../lib/feature-flags', () => ({
  useFeatureFlag: (name: string) => ({
    state: name === 'live_traffic' ? mockFlag : 'off',
    retry: () => undefined,
  }),
}));

const T = (hhmm: string) => `2026-12-18T${hhmm}:00+02:00`;
const at = (hhmm: string) => new Date(T(hhmm));
const stop = (seq: number, kind: TripStop['kind'], label: string, eta: string): TripStop => ({
  seq,
  kind,
  label,
  point: null,
  etaAt: T(eta),
  promisedAt: null,
  status: 'pending',
});

// As the server writes a trip from the campus (b33_accept): the seat's stop is its DROP-OFF, and the pickup
// time is the departure for everyone (03 line 487), so "I'm here" opens at departure - 15, Absent at + 5.
const fromCampus: DriverTrip = {
  relation: 'driver',
  id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  status: 'boarding',
  isFull: false,
  direction: 'from_campus',
  campus: { id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a', code: 'CST', shortName: 'CST' },
  departureAt: T('17:30'),
  latestArrivalAt: null,
  plannedArrivalAt: T('18:10'),
  seatsTotal: 3,
  seatsLeft: 2,
  editSeq: 1,
  routeVersion: 1,
  routeStatus: 'ready',
  notes: null,
  route: null,
  driver: { id: 'd', firstName: 'Rami', lastName: 'K', verified: true },
  stops: [
    stop(0, 'origin', 'CST', '17:30'),
    stop(1, 'dropoff', 'Dbayeh', '17:50'),
    stop(2, 'destination', 'Home', '18:10'),
  ],
  pendingRequestsCount: 0,
  boardingAt: null,
  startedAt: null,
  driverStartedAt: null,
  arrivedAt: null,
  seats: [
    {
      bookingId: '00000000-0000-4000-8000-000000000001',
      status: 'confirmed',
      pickupSeq: 1,
      atPickupAt: null,
      boardedAt: null,
      hereOpensAt: T('17:15'),
      absentOpensAt: T('17:35'),
      codeState: 'open',
      rider: {
        id: '5b000000-0000-4000-8000-000000000003',
        firstName: 'Jad',
        lastName: 'Tannous',
        verified: false,
      },
    },
  ],
};

const actions = {
  busy: false,
  notice: null,
  consent: null,
  codeMisses: 0,
  codeLocked: new Set<string>(),
  canResume: false,
  sharing: false,
  clearCodeNotice: () => undefined,
} as unknown as TripDayActions;

const CAMPUS_URL =
  'https://www.google.com/maps/@?api=1&map_action=map&center=33.86530%2C35.56320&zoom=12&layer=traffic';

const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

// The campus has its own point; every other stop is a member's.
const placed = (direction: DriverTrip['direction']): DriverTrip => {
  const campusSeq = direction === 'to_campus' ? 2 : 0;
  return {
    ...fromCampus,
    direction,
    stops: fromCampus.stops.map((s) => ({
      ...s,
      point:
        s.seq === campusSeq
          ? { lat: 33.8653, lng: 35.5632 }
          : { lat: 33.9 + s.seq / 100, lng: 35.6 },
    })),
  };
};

describe('See live traffic on the driver’s trip day', () => {
  beforeEach(() => {
    mockFlag = 'on';
    open.mockClear();
  });

  it.each(['off', 'loading', 'error'] as const)(
    'shows nothing while the switch is %s',
    async (flag) => {
      mockFlag = flag;
      await renderWithI18n(
        <TripDayScreen
          trip={placed('to_campus')}
          now={at('17:36')}
          actions={actions}
          onBack={() => undefined}
          onNavigate={() => undefined}
        />,
      );
      expect(screen.queryByRole('button', { name: 'See live traffic' })).not.toBeOnTheScreen();
    },
  );

  it.each(['to_campus', 'from_campus'] as const)(
    'opens the traffic map on the campus only (%s)',
    async (direction) => {
      await renderWithI18n(
        <TripDayScreen
          trip={placed(direction)}
          now={at('17:36')}
          actions={actions}
          onBack={() => undefined}
          onNavigate={() => undefined}
        />,
      );
      await fireEvent.press(screen.getByRole('button', { name: 'See live traffic' }));
      expect(open.mock.calls).toEqual([[CAMPUS_URL]]);
    },
  );

  it('is not offered once the trip is over', async () => {
    await renderWithI18n(
      <TripDayScreen
        trip={{ ...placed('from_campus'), status: 'completed' }}
        now={at('18:30')}
        actions={actions}
        onBack={() => undefined}
        onNavigate={() => undefined}
      />,
    );
    expect(screen.queryByRole('button', { name: 'See live traffic' })).not.toBeOnTheScreen();
  });
});
