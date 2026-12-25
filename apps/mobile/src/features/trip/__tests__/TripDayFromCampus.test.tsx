// A trip from the campus on the trip day (05 M36 "Driver actions", DS-07; second trip-day check, 24 Dec 2026): the
// driver gets the code field and Absent for the passenger waiting at the campus. Fictitious data only.
import type { DriverTrip, TripStop } from '@cousj/api-client';
import { screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { driverDay } from '../trip-day-driver';
import { TripDayScreen } from '../screens/TripDayScreen';
import type { TripDayActions } from '../useTripDayActions';

const mockMapChips = jest.fn<undefined, [string[]]>();
jest.mock('../../../map', () => ({
  RouteMap: ({ chips }: { chips: { text: string }[] }) => {
    mockMapChips(chips.map((chip) => chip.text));
    return null;
  },
}));

// The screen asks for the contest window with the day (useContestWindow's own tests cover the read).
jest.mock('../useContestWindow', () => ({ useContestWindow: () => 1440 }));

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

describe('a trip from the campus: the passengers board at the campus', () => {
  it('offers the code field, I am here and Absent for the passenger waiting at the campus', () => {
    const next = driverDay(fromCampus, at('17:36')).next;
    expect(next?.rider?.name).toBe('Jad Tannous');
    expect(next?.here).toBe('ready');
    expect(next?.absent).toBe('ready');
    expect(next?.code).toBe(true);
  });

  it('shows them on the trip day', async () => {
    await renderWithI18n(
      <TripDayScreen
        trip={fromCampus}
        now={at('17:36')}
        actions={actions}
        onBack={() => undefined}
        onNavigate={() => undefined}
      />,
    );
    expect(screen.getByTestId('tripday.code.field')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Absent' })).toBeOnTheScreen();
  });

  it('names the rider on the drop-off chip: the seat’s stop from a campus (07 §5.3)', async () => {
    const trip = {
      ...fromCampus,
      route: '_p~iF~ps|U_ulLnnqC',
      stops: fromCampus.stops.map((s) => ({
        ...s,
        point: { lat: 33.9 + s.seq / 100, lng: 35.56 },
      })),
    };
    await renderWithI18n(
      <TripDayScreen
        trip={trip}
        now={at('17:36')}
        actions={actions}
        onBack={() => undefined}
        onNavigate={() => undefined}
      />,
    );
    expect(mockMapChips.mock.lastCall?.[0]).toEqual([expect.stringMatching(/^Jad T\. · /)]);
  });
});

// After the last passenger leaves a trip from the campus, the server opens no new session (03 §3.16), so the screen
// must not invite a tap that can only fail. To the campus, sharing goes on to the campus (08 L-5).
describe('sharing again with no live seat', () => {
  const STRIP = "You're not sharing your position";
  const running = (direction: DriverTrip['direction'], seats: DriverTrip['seats']) =>
    renderWithI18n(
      <TripDayScreen
        trip={{
          ...fromCampus,
          direction,
          status: 'in_progress',
          startedAt: T('17:30'),
          driverStartedAt: T('17:30'),
          seats,
        }}
        now={at('17:36')}
        actions={{ ...actions, canResume: true }}
        onBack={() => undefined}
        onNavigate={() => undefined}
      />,
    );

  it('from the campus with a live seat, offers it', async () => {
    await running('from_campus', fromCampus.seats);
    expect(screen.getByText(STRIP)).toBeOnTheScreen();
  });

  it('from the campus with no live seat, does not offer it', async () => {
    await running('from_campus', []);
    expect(screen.queryByText(STRIP)).toBeNull();
    expect(screen.getByRole('button', { name: 'Navigate' })).toBeOnTheScreen();
  });

  it('to the campus with no live seat, still offers it', async () => {
    await running('to_campus', []);
    expect(screen.getByText(STRIP)).toBeOnTheScreen();
  });
});
