// M36's driver sheet as the boards draw it (issue 1418, day-safety-2, 3 and 4): the next stop with its passenger's
// name over the place, the later stops as the same numbered rows, dividers and the campus mark. Fictitious personas.
import type { DriverTrip, TripStop } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import BottomSheet from '@gorhom/bottom-sheet';
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { textStyle } from '../../../ui/AppText';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { TripDayScreen } from '../screens/TripDayScreen';

jest.mock('../../../map', () => ({ RouteMap: () => null }));
jest.mock('../useContestWindow', () => ({ useContestWindow: () => 1440 }));
jest.mock('../screens/InterruptTripHost', () => ({ InterruptTripHost: () => null }));
jest.mock('../screens/LiveTrafficButton', () => ({ LiveTrafficButton: () => null }));

const NOW = new Date('2026-12-18T07:30:00+02:00');
const at = (time: string) => `2026-12-18T${time}:00+02:00`;
const stop = (seq: number, kind: TripStop['kind'], label: string, time: string): TripStop => ({
  seq,
  kind,
  label,
  point: null,
  etaAt: at(time),
  promisedAt: null,
  status: 'pending',
});
const seat = (n: number, firstName: string, lastName: string): DriverTrip['seats'][number] => ({
  bookingId: `00000000-0000-4000-8000-00000000000${String(n)}`,
  status: 'confirmed',
  pickupSeq: n,
  atPickupAt: null,
  boardedAt: null,
  hereOpensAt: at('07:26'),
  absentOpensAt: at('07:46'),
  codeState: 'open',
  rider: { id: `rider-${String(n)}`, firstName, lastName, verified: n === 1 },
});
const trip: DriverTrip = {
  relation: 'driver',
  id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  status: 'in_progress',
  isFull: false,
  direction: 'to_campus',
  campus: { id: 'campus', code: 'CST', shortName: 'CST Mar Roukoz' },
  departureAt: at('07:25'),
  latestArrivalAt: at('07:55'),
  plannedArrivalAt: at('07:53'),
  seatsTotal: 3,
  seatsLeft: 1,
  editSeq: 1,
  routeVersion: 1,
  routeStatus: 'ready',
  notes: null,
  route: null,
  driver: { id: 'd', firstName: 'Karim', lastName: 'Haddad', verified: true },
  stops: [
    stop(0, 'origin', 'Achrafieh', '07:25'),
    stop(1, 'pickup', 'Jal el Dib, by the bus stop', '07:41'),
    stop(2, 'pickup', 'Dekwaneh, by the pharmacy', '07:47'),
    stop(3, 'destination', 'CST', '07:53'),
  ],
  pendingRequestsCount: 0,
  boardingAt: null,
  startedAt: at('07:25'),
  driverStartedAt: at('07:25'),
  arrivedAt: null,
  seats: [seat(1, 'Maya', 'Khoury'), seat(2, 'Rami', 'Fares')],
};

const show = () =>
  renderWithI18n(
    <TripDayScreen
      trip={trip}
      now={NOW}
      actions={
        {
          busy: false,
          notice: null,
          consent: null,
          codeMisses: 0,
          codeLocked: new Set<string>(),
          canResume: false,
          sharing: false,
          clearCodeNotice: () => undefined,
          start: () => undefined,
          arrived: () => undefined,
          here: () => undefined,
          absent: () => undefined,
          code: () => undefined,
          boardWithoutCode: () => undefined,
          resume: () => undefined,
        } as never
      }
      onBack={() => undefined}
      onNavigate={() => undefined}
    />,
  );

describe('TripDayScreen, the driver sheet as the M36 boards draw it', () => {
  it('writes "Next stop" small, and the passenger\'s name over the place', async () => {
    await show();
    expect(screen.getByText('Next stop · 07:41')).toHaveStyle({
      fontSize: textStyle('caption', 'ios').fontSize,
    });
    expect(screen.getByTestId('tripday.rider')).toHaveStyle({
      fontSize: textStyle('cardTitle', 'ios').fontSize,
    });
    const texts = visibleTexts().join('|');
    expect(texts.indexOf('Maya Khoury')).toBeLessThan(texts.indexOf('Jal el Dib, by the bus stop'));
  });

  it('draws "I\'m here" outlined', async () => {
    await show();
    const [surface] = screen.getByTestId('tripday.here-box').children;
    if (surface === undefined || typeof surface === 'string') throw new Error('no surface');
    const { style } = surface.props as { style: object };
    expect(StyleSheet.flatten(style)).toMatchObject({ backgroundColor: tokens.color.sys.surface });
  });

  it('draws each later stop with its number, the passenger, and the place with the time', async () => {
    await show();
    expect(screen.getByText('Rami Fares')).toBeOnTheScreen();
    expect(screen.getByText('Dekwaneh, by the pharmacy · 07:47')).toBeOnTheScreen();
    // The number is drawn, and not a second stop for a screen reader: the row already says it.
    expect(screen.queryByLabelText('Stop 2')).toBeNull();
    expect(screen.getByLabelText('Stop 2', { includeHiddenElements: true })).toHaveTextContent('2');
    expect(screen.getByTestId('tripday.campus-mark', { includeHiddenElements: true })).toBeTruthy();
  });

  it('asks the half for the room of its stops and the campus, so none is behind Start trip', async () => {
    const draw = jest.spyOn(BottomSheet.prototype, 'render');
    await show();
    // The code field and the two buttons make the peek taller than the screen's middle.
    const summary = screen.getByTestId('tripday.sheet-peek').children[0];
    if (summary === undefined || typeof summary === 'string') throw new Error('no summary');
    await fireEvent(summary, 'layout', { nativeEvent: { layout: { height: 600 } } });
    await fireEvent(screen.getByTestId('tripday.rows'), 'layout', {
      nativeEvent: { layout: { height: 150 } },
    });
    const { snapPoints } = (draw.mock.contexts.at(-1) as { props: { snapPoints: number[] } }).props;
    expect((snapPoints[1] ?? 0) - (snapPoints[0] ?? 0)).toBe(150);
    expect(screen.getByTestId('tripday.rows')).toContainElement(screen.getByText('Rami Fares'));
    expect(screen.getByTestId('tripday.rows')).toContainElement(
      screen.getByTestId('tripday.campus-mark', { includeHiddenElements: true }),
    );
    draw.mockRestore();
  });
});
