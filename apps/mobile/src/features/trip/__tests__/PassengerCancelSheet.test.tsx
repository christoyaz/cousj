// M31 for the passenger (05 M31, S0-67; B36 part 5): a confirmation sheet over the trip, "Cancel your seat?". A free
// cancel shows no strip; a late one shows the late line naming the driver (without the wallet, X6: no fee amount).
// Cancel my seat (filled red) over Keep my seat. The terms are the server's: until they come, and when they could
// not be read, Cancel my seat cannot run (the failure has Try again). Fed by props; the page sends the cancel.
import type { CancelTerms } from '@cousj/api-client';
import { fireEvent, screen } from '@testing-library/react-native';
import { createElement, Fragment, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { renderWithI18n } from '../../../test/render';
import {
  PassengerCancelSheet,
  type PassengerCancelSheetProps,
} from '../screens/PassengerCancelSheet';

// The library's modal draws its children in place (the ConfirmSheet tests cover the sheet itself).
function MockBottomSheetModal({ ref, children }: { ref?: Ref<unknown>; children?: ReactNode }) {
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
  return createElement(Fragment, null, children);
}
jest.mock('@gorhom/bottom-sheet', () => ({
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));

const free: CancelTerms = {
  free: true,
  reason: 'window',
  countsAsLate: false,
  feeMinor: null,
  reasonRequired: false,
  passengersAffected: null,
};
const late: CancelTerms = { ...free, free: false, reason: 'late', countsAsLate: true };
const LATE =
  'Departure is less than 2 hours away, so this counts as a late cancellation. Karim Haddad will be notified.';

function props(patch: Partial<PassengerCancelSheetProps> = {}): PassengerCancelSheetProps {
  return {
    visible: true,
    terms: { status: 'ready', terms: free },
    driverName: 'Karim Haddad',
    submitting: false,
    onConfirm: jest.fn(),
    onKeep: jest.fn(),
    onRetry: jest.fn(),
    ...patch,
  };
}

describe('PassengerCancelSheet (M31, the passenger)', () => {
  it('asks "Cancel your seat?" and shows no strip on a free cancel', async () => {
    await renderWithI18n(<PassengerCancelSheet {...props()} />);
    expect(screen.getByRole('header', { name: 'Cancel your seat?' })).toBeOnTheScreen();
    expect(screen.queryByText(/late cancellation/)).toBeNull();
  });

  it('a free cancel after the driver changed the trip also shows no strip', async () => {
    const edited = { ...free, reason: 'trip_edited' as const };
    await renderWithI18n(
      <PassengerCancelSheet {...props({ terms: { status: 'ready', terms: edited } })} />,
    );
    expect(screen.queryByText(/late cancellation/)).toBeNull();
  });

  it('cancels with the plain button, and tells the page the terms had no late notice', async () => {
    const p = props();
    await renderWithI18n(<PassengerCancelSheet {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel my seat' }));
    expect(p.onConfirm).toHaveBeenCalledTimes(1);
  });

  it("on a late cancel shows the late line with the driver's name, and the button repeats it", async () => {
    const p = props({ terms: { status: 'ready', terms: late } });
    await renderWithI18n(<PassengerCancelSheet {...p} />);
    expect(screen.getByText(LATE)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: `Cancel my seat: ${LATE}` }));
    expect(p.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('keeps the seat with Keep my seat', async () => {
    const p = props();
    await renderWithI18n(<PassengerCancelSheet {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Keep my seat' }));
    expect(p.onKeep).toHaveBeenCalledTimes(1);
    expect(p.onConfirm).not.toHaveBeenCalled();
  });

  it('cannot cancel while the terms load', async () => {
    const p = props({ terms: { status: 'loading' } });
    await renderWithI18n(<PassengerCancelSheet {...p} />);
    expect(screen.getByText('Checking what this cancellation means…')).toBeOnTheScreen();
    const confirm = screen.getByRole('button', { name: 'Cancel my seat' });
    expect(confirm).toBeDisabled();
    await fireEvent.press(confirm);
    expect(p.onConfirm).not.toHaveBeenCalled();
  });

  it('cannot cancel when the terms could not be read, and offers Try again', async () => {
    const p = props({
      terms: { status: 'error', error: { code: 'network', params: {} } },
    });
    await renderWithI18n(<PassengerCancelSheet {...p} />);
    expect(screen.getByRole('button', { name: 'Cancel my seat' })).toBeDisabled();
    await fireEvent.press(screen.getByTestId('trip.cancel.terms.error'));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows a refusal in the sheet', async () => {
    await renderWithI18n(
      <PassengerCancelSheet {...props({ error: 'Something went wrong. Try again.' })} />,
    );
    expect(screen.getByTestId('trip.cancel.refusal')).toBeOnTheScreen();
    expect(screen.getByText('Something went wrong. Try again.')).toBeOnTheScreen();
  });
});

describe('PassengerCancelSheet with money held (X6)', () => {
  it('says test mode and the fee on a late cancel', async () => {
    await renderWithI18n(
      <PassengerCancelSheet
        {...props({ terms: { status: 'ready', terms: { ...late, feeMinor: 80 } } })}
      />,
    );
    const line =
      'Departure is less than 2 hours away, so a late cancellation fee of up to $0.80 (test) applies. Karim Haddad will be notified.';
    expect(screen.getByText(line)).toBeOnTheScreen();
    expect(screen.getByText(/TEST MODE/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: `Cancel my seat: ${line}` })).toBeOnTheScreen();
  });

  it('shows neither on a late cancel with nothing to pay', async () => {
    await renderWithI18n(
      <PassengerCancelSheet
        {...props({ terms: { status: 'ready', terms: { ...late, feeMinor: 0 } } })}
      />,
    );
    expect(screen.getByText(LATE)).toBeOnTheScreen();
    expect(screen.queryByText(/TEST MODE/)).toBeNull();
  });
});
