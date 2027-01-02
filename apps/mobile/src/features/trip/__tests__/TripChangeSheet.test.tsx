// M32 for the passenger (05 M32, S0-111; B36): a sheet over the trip, "Karim Haddad changed Monday's trip", each
// change as the old value struck through → the new one (departure, pickup, "At CST by"), Keep my seat (filled) and
// Cancel for free. Until the change is read neither action runs; a failed read has Try again. Fed by props.
import type { TripChange } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { createElement, Fragment, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { resetConnection, setConnection } from '../../../lib/connection';
import { textStyle } from '../../../ui/AppText';
import { renderWithI18n } from '../../../test/render';
import { TripChangeSheet, type TripChangeSheetProps } from '../screens/TripChangeSheet';

function MockBottomSheetModal({ ref, children }: { ref?: Ref<unknown>; children?: ReactNode }) {
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
  return createElement(Fragment, null, children);
}
jest.mock('@gorhom/bottom-sheet', () => ({
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));

// Monday 28 Dec 2026, Beirut: 05:25 UTC is 07:25 (UTC+2).
const change: TripChange = {
  changeId: 7,
  editSeq: 2,
  createdAt: '2026-12-21T10:00:00+00:00',
  acknowledged: false,
  fields: [
    { name: 'departure_at', old: '2026-12-28T05:25:00+00:00', new: '2026-12-28T05:35:00+00:00' },
    {
      name: 'latest_arrival_at',
      old: '2026-12-28T06:05:00+00:00',
      new: '2026-12-28T06:15:00+00:00',
    },
  ],
  newPickupEtaAt: '2026-12-28T05:49:00+00:00',
};

function props(patch: Partial<TripChangeSheetProps> = {}): TripChangeSheetProps {
  return {
    visible: true,
    query: { status: 'ready', change },
    driverName: 'Karim Haddad',
    departureAt: new Date('2026-12-28T05:35:00Z'),
    direction: 'to_campus',
    campus: 'CST Mar Roukoz',
    keeping: false,
    onKeep: jest.fn(),
    onCancelFree: jest.fn(),
    onDismiss: jest.fn(),
    onRetry: jest.fn(),
    ...patch,
  };
}

describe('TripChangeSheet (M32)', () => {
  it('names the driver and the day, and shows each change as old → new, the pickup as the new range', async () => {
    await renderWithI18n(<TripChangeSheet {...props()} />);
    expect(
      screen.getByRole('header', { name: "Karim Haddad changed Monday's trip" }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: "Karim Haddad changed Monday's trip" })).toHaveProp(
      'testID',
      'sheet-title',
    );
    expect(screen.getByLabelText('Departure, was 07:25, now 07:35')).toBeOnTheScreen();
    expect(screen.getByLabelText('At CST Mar Roukoz by, was 08:05, now 08:15')).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Pickup, now 07:47/)).toBeOnTheScreen();
    expect(screen.getByText('07:25')).toBeOnTheScreen();
  });

  it('makes the new value the larger one, the struck old one small (the M32 board)', async () => {
    await renderWithI18n(<TripChangeSheet {...props()} />);
    const size = (text: string) => screen.getByText(text, { includeHiddenElements: true });
    expect(size('07:25')).toHaveStyle({ fontSize: textStyle('secondary', 'ios').fontSize });
    expect(size('07:35')).toHaveStyle({ fontSize: textStyle('cardTitle', 'ios').fontSize });
  });

  it('writes "Cancel for free" in red in its outlined button (the M32 board)', async () => {
    await renderWithI18n(<TripChangeSheet {...props()} />);
    expect(screen.getByText('Cancel for free')).toHaveStyle({ color: tokens.color.sys.error });
  });

  it('says so when only the seats or the note changed, and shows no row', async () => {
    await renderWithI18n(
      <TripChangeSheet
        {...props({
          query: {
            status: 'ready',
            change: {
              ...change,
              fields: [{ name: 'seats_total', old: 2, new: 3 }],
            },
          },
        })}
      />,
    );
    expect(screen.getByText('The driver changed other details of the trip.')).toBeOnTheScreen();
    expect(screen.queryByTestId('trip.changes.row')).toBeNull();
    expect(screen.getByRole('button', { name: 'Keep my seat' })).toBeOnTheScreen();
  });

  it('says the car changed, and not that the trip was changed back', async () => {
    const fields: TripChange['fields'] = [{ name: 'vehicle_id', old: null, new: null }];
    await renderWithI18n(
      <TripChangeSheet {...props({ query: { status: 'ready', change: { ...change, fields } } })} />,
    );
    expect(screen.getByText('The driver changed the car.')).toBeOnTheScreen();
    expect(screen.queryByText('The driver changed other details of the trip.')).toBeNull();
    expect(screen.queryByText('The driver changed the trip, then changed it back.')).toBeNull();
    expect(screen.queryByTestId('trip.changes.row')).toBeNull();
  });

  it('says the trip was changed back when no field is left, with no row on a trip from campus', async () => {
    await renderWithI18n(
      <TripChangeSheet
        {...props({
          direction: 'from_campus',
          query: { status: 'ready', change: { ...change, fields: [] } },
        })}
      />,
    );
    expect(
      screen.getByText('The driver changed the trip, then changed it back.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('The driver changed other details of the trip.')).toBeNull();
    expect(screen.queryByTestId('trip.changes.row')).toBeNull();
    expect(screen.getByRole('button', { name: 'Keep my seat' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Cancel for free' })).toBeOnTheScreen();
  });

  // An edit re-times the pickups and the change has no old pickup (03 §3.8): the pickup may have moved all the same.
  it('still shows the pickup time on a trip to the campus when the trip was changed back', async () => {
    await renderWithI18n(
      <TripChangeSheet
        {...props({ query: { status: 'ready', change: { ...change, fields: [] } } })}
      />,
    );
    expect(screen.getByLabelText(/^Pickup, now 07:47/)).toBeOnTheScreen();
    expect(
      screen.getByText('The driver changed the trip, then changed it back.'),
    ).toBeOnTheScreen();
  });

  it('does not say it while a time or another detail is still changed', async () => {
    await renderWithI18n(<TripChangeSheet {...props()} />);
    expect(screen.queryByText('The driver changed the trip, then changed it back.')).toBeNull();
    await renderWithI18n(
      <TripChangeSheet
        {...props({
          query: {
            status: 'ready',
            change: { ...change, fields: [{ name: 'seats_total', old: 2, new: 3 }] },
          },
        })}
      />,
    );
    expect(screen.queryByText('The driver changed the trip, then changed it back.')).toBeNull();
    expect(screen.getByText('The driver changed other details of the trip.')).toBeOnTheScreen();
  });

  it('says nothing about a change back while the change is loading', async () => {
    await renderWithI18n(<TripChangeSheet {...props({ query: { status: 'loading' } })} />);
    expect(screen.queryByText('The driver changed the trip, then changed it back.')).toBeNull();
  });

  it('a pin-only change shows the new pickup and no "other details" line', async () => {
    await renderWithI18n(
      <TripChangeSheet
        {...props({
          query: {
            status: 'ready',
            change: { ...change, fields: [{ name: 'home_pin_moved_m', old: null, new: 300 }] },
          },
        })}
      />,
    );
    expect(screen.getByLabelText(/^Pickup, now 07:47/)).toBeOnTheScreen();
    expect(screen.queryByText('The driver changed other details of the trip.')).toBeNull();
  });

  it('shows no pickup line on a trip from the campus', async () => {
    await renderWithI18n(<TripChangeSheet {...props({ direction: 'from_campus' })} />);
    expect(screen.queryByText('Pickup')).toBeNull();
    expect(screen.getByLabelText('Departure, was 07:25, now 07:35')).toBeOnTheScreen();
  });

  it('Keep my seat and Cancel for free call their handlers', async () => {
    const onKeep = jest.fn();
    const onCancelFree = jest.fn();
    await renderWithI18n(<TripChangeSheet {...props({ onKeep, onCancelFree })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Keep my seat' }));
    expect(onKeep).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel for free' }));
    expect(onCancelFree).toHaveBeenCalledTimes(1);
  });

  it('cannot run either action before the change is read', async () => {
    const onKeep = jest.fn();
    const onCancelFree = jest.fn();
    await renderWithI18n(
      <TripChangeSheet {...props({ query: { status: 'loading' }, onKeep, onCancelFree })} />,
    );
    expect(screen.getByText('Checking what changed…')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Keep my seat' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel for free' }));
    expect(onKeep).not.toHaveBeenCalled();
    expect(onCancelFree).not.toHaveBeenCalled();
  });

  it('a failed read has Try again and no action', async () => {
    const onRetry = jest.fn();
    const onKeep = jest.fn();
    await renderWithI18n(
      <TripChangeSheet
        {...props({
          query: { status: 'error', error: { code: 'unknown', params: {} } },
          onRetry,
          onKeep,
        })}
      />,
    );
    await fireEvent.press(screen.getByTestId('trip.changes.error'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Keep my seat' }));
    expect(onKeep).not.toHaveBeenCalled();
  });

  it('shows a refusal of Keep my seat above the actions', async () => {
    await renderWithI18n(<TripChangeSheet {...props({ error: 'Something went wrong.' })} />);
    expect(screen.getByTestId('trip.changes.refusal')).toBeOnTheScreen();
    expect(screen.getByText('Something went wrong.')).toBeOnTheScreen();
  });
});

describe('offline (05 §4.1, S-OFF)', () => {
  beforeEach(() => setConnection({ offline: true }));
  afterEach(() => resetConnection());

  it('greys keeping and cancelling a changed seat and says why', async () => {
    await renderWithI18n(<TripChangeSheet {...props()} />);
    expect(screen.getByRole('button', { name: 'Keep my seat' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel for free' })).toBeDisabled();
    expect(screen.getByText('This needs an internet connection.')).toBeOnTheScreen();
  });
});
