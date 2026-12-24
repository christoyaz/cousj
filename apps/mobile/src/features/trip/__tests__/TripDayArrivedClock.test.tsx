// DS-07 (phone run, 24 Dec 2026): « Arrived » opens at the departure time on a started trip, and a screen left open
// sees it open by itself as the time passes (05 M36: re-read every 30 s). The clock is the phone's own (`useNow`).
import type { DriverTrip, TripStop } from '@cousj/api-client';
import { act, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { TripDayScreen } from '../screens/TripDayScreen';
import type { TripDayActions } from '../useTripDayActions';
import { useNow } from '../useNow';

jest.mock('../../../map', () => ({ RouteMap: () => null }));
// The screen asks for the contest window with the day (useContestWindow's own tests cover the read).
jest.mock('../useContestWindow', () => ({ useContestWindow: () => 1440 }));

const START = new Date('2026-12-18T17:00:00+02:00');
const at = (secondsFromStart: number) =>
  new Date(START.getTime() + secondsFromStart * 1000).toISOString();
const stop = (seq: number, kind: TripStop['kind'], label: string, etaAt: string): TripStop => ({
  seq,
  kind,
  label,
  point: null,
  etaAt,
  promisedAt: null,
  status: 'pending',
});

// Started by the driver's own tap before the departure (03 TR-3: in_progress at once), departure in 45 s.
const started: DriverTrip = {
  relation: 'driver',
  id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  status: 'in_progress',
  isFull: false,
  direction: 'to_campus',
  campus: { id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a', code: 'CST', shortName: 'CST' },
  departureAt: at(45),
  latestArrivalAt: at(2400),
  plannedArrivalAt: at(2100),
  seatsTotal: 3,
  seatsLeft: 2,
  editSeq: 1,
  routeVersion: 1,
  routeStatus: 'ready',
  notes: null,
  route: null,
  driver: { id: 'd', firstName: 'Rami', lastName: 'K', verified: true },
  stops: [
    stop(0, 'origin', 'Home', at(45)),
    stop(1, 'pickup', 'Dbayeh', at(300)),
    stop(2, 'destination', 'CST', at(2100)),
  ],
  pendingRequestsCount: 0,
  boardingAt: null,
  startedAt: at(-120),
  driverStartedAt: at(-120),
  arrivedAt: null,
  seats: [
    {
      bookingId: '00000000-0000-4000-8000-000000000001',
      status: 'boarded',
      pickupSeq: 1,
      atPickupAt: null,
      boardedAt: at(-60),
      hereOpensAt: at(-900),
      absentOpensAt: at(300),
      codeState: 'used',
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

// The route's own pairing: the phone's clock, read again every 30 s, feeds the screen.
function Day() {
  const now = useNow();
  return (
    <TripDayScreen
      trip={started}
      now={now}
      actions={actions}
      onBack={() => undefined}
      onNavigate={() => undefined}
    />
  );
}

const arrived = () => screen.getByRole('button', { name: 'Arrived' });

describe('« Arrived » on a trip the driver started, with the screen left open', () => {
  beforeEach(() => jest.useFakeTimers({ now: START }));
  afterEach(() => jest.useRealTimers());

  it('is inactive before the departure and opens by itself within 30 s after it', async () => {
    await renderWithI18n(<Day />);
    expect(arrived()).toBeDisabled();
    await act(async () => {
      jest.advanceTimersByTime(30_000);
      await Promise.resolve();
    });
    expect(arrived()).toBeDisabled();
    await act(async () => {
      jest.advanceTimersByTime(30_000);
      await Promise.resolve();
    });
    expect(arrived()).toBeEnabled();
  });

  it('stays open 4 minutes later, whatever else ticks', async () => {
    await renderWithI18n(<Day />);
    await act(async () => {
      jest.advanceTimersByTime(4 * 60_000);
      await Promise.resolve();
    });
    expect(arrived()).toBeEnabled();
  });
});
