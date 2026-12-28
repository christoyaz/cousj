// M31 for the driver (05 M31, S0-67, S0-111; B36 part 4c): a confirmation sheet over the trip, "Cancel your
// trip?", how many passengers will be told (the server's passengers_affected; the held money line only with the wallet), and on a
// late cancel the late line and a required reason (Car problem, Illness, Emergency, Schedule change, Other) with
// an optional text of at most 140 characters. Cancel trip (filled red, its name repeating the consequence) over
// Keep my trip. The terms are the server's: until they come, and when they could not be read, Cancel trip
// cannot run (the failure has Try again). Fed by props; the page sends the cancel.
import type { CancelTerms } from '@cousj/api-client';
import { act, fireEvent, screen } from '@testing-library/react-native';
import {
  createElement,
  Fragment,
  useEffect,
  useImperativeHandle,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { renderWithI18n } from '../../../test/render';
import { DriverCancelSheet, type DriverCancelSheetProps } from '../screens/DriverCancelSheet';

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
  passengersAffected: 2,
};
const late: CancelTerms = {
  free: false,
  reason: 'late',
  countsAsLate: true,
  feeMinor: null,
  reasonRequired: true,
  passengersAffected: 1,
};

function props(patch: Partial<DriverCancelSheetProps> = {}): DriverCancelSheetProps {
  return {
    visible: true,
    terms: { status: 'ready', terms: free },
    submitting: false,
    onConfirm: jest.fn(),
    onKeep: jest.fn(),
    onRetry: jest.fn(),
    ...patch,
  };
}

/** Draws the sheet with props a test changes later (show), inside the providers of the first render. */
const host: { show?: (next: DriverCancelSheetProps) => void } = {};
function Host({ initial }: { initial: DriverCancelSheetProps }) {
  const [shown, setShown] = useState(initial);
  useEffect(() => {
    host.show = setShown;
  }, []);
  return <DriverCancelSheet {...shown} />;
}
const show = (next: DriverCancelSheetProps) => host.show?.(next);

// Without the wallet (X6 off, the default) there is no money to give back: the sheet only says who is told
// (copy-notes conflict 21, S0-58). The refund sentence is the wallet's, shown only when `walletOn`.
const NOTICE_2 = '2 passengers will be told.';
const REFUND_2 = '2 passengers will be told. Any money held for their seats is returned.';
const LATE = 'This counts as a late cancellation on your record.';

describe('DriverCancelSheet (M31, the driver)', () => {
  it('asks "Cancel your trip?" and says who will be told, from the server\'s terms', async () => {
    await renderWithI18n(<DriverCancelSheet {...props()} />);
    expect(screen.getByRole('header', { name: 'Cancel your trip?' })).toBeOnTheScreen();
    expect(screen.getByText(NOTICE_2)).toBeOnTheScreen();
    expect(screen.queryByText(/refund/i)).toBeNull();
    expect(screen.queryByText(LATE)).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('says so when no passenger has a seat, and when one has', async () => {
    await renderWithI18n(
      <Host
        initial={props({ terms: { status: 'ready', terms: { ...free, passengersAffected: 0 } } })}
      />,
    );
    expect(screen.getByText('No passenger has a seat on this trip.')).toBeOnTheScreen();
    await act(() =>
      show(props({ terms: { status: 'ready', terms: { ...free, passengersAffected: 1 } } })),
    );
    expect(screen.getByText('1 passenger will be told.')).toBeOnTheScreen();
  });

  it('adds the refund sentence only when the wallet is on (X6)', async () => {
    await renderWithI18n(<DriverCancelSheet {...props({ walletOn: true })} />);
    expect(screen.getByText(REFUND_2)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: `Cancel trip: ${REFUND_2}` })).toBeOnTheScreen();
  });

  it('with the wallet on, still says so when no passenger has a seat', async () => {
    await renderWithI18n(
      <DriverCancelSheet
        {...props({
          walletOn: true,
          terms: { status: 'ready', terms: { ...free, passengersAffected: 0 } },
        })}
      />,
    );
    expect(screen.getByText('No passenger has a seat on this trip.')).toBeOnTheScreen();
  });

  it('cancels a free trip with no reason, the button naming the consequence', async () => {
    const p = props();
    await renderWithI18n(<DriverCancelSheet {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: `Cancel trip: ${NOTICE_2}` }));
    expect(p.onConfirm).toHaveBeenCalledWith({ reasonCode: null, reasonText: '' });
  });

  it('keeps the trip with Keep my trip', async () => {
    const p = props();
    await renderWithI18n(<DriverCancelSheet {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Keep my trip' }));
    expect(p.onKeep).toHaveBeenCalledTimes(1);
    expect(p.onConfirm).not.toHaveBeenCalled();
  });

  it('on a late cancel, shows the late line and needs a reason before it can cancel', async () => {
    const p = props({ terms: { status: 'ready', terms: late } });
    await renderWithI18n(<DriverCancelSheet {...p} />);
    expect(screen.getByText(LATE)).toBeOnTheScreen();
    const confirm = screen.getByRole('button', {
      name: `Cancel trip: 1 passenger will be told. ${LATE}`,
    });
    expect(confirm).toBeDisabled();
    const group = screen.getByTestId('trip.cancel.reasons');
    expect(group).toHaveProp('accessibilityRole', 'radiogroup');
    expect(group).toHaveProp('accessibilityLabel', 'Reason');
    expect(screen.getAllByRole('radio').map((r) => r.props.accessibilityLabel as string)).toEqual([
      'Car problem',
      'Illness',
      'Emergency',
      'Schedule change',
      'Other',
    ]);
    await fireEvent.press(confirm);
    expect(p.onConfirm).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Illness' }));
    expect(screen.getByRole('radio', { name: 'Illness' })).toBeChecked();
    await fireEvent.changeText(
      screen.getByLabelText('Add a few words (optional)'),
      '  Fever since this morning.  ',
    );
    await fireEvent.press(confirm);
    expect(p.onConfirm).toHaveBeenCalledWith({
      reasonCode: 'illness',
      reasonText: 'Fever since this morning.',
    });
  });

  it('keeps the reason text to 140 characters', async () => {
    await renderWithI18n(
      <DriverCancelSheet {...props({ terms: { status: 'ready', terms: late } })} />,
    );
    await fireEvent.changeText(
      screen.getByLabelText('Add a few words (optional)'),
      'x'.repeat(160),
    );
    expect(screen.getByLabelText('Add a few words (optional)')).toHaveDisplayValue('x'.repeat(140));
  });

  it('starts again with no reason each time it opens', async () => {
    const p = props({ terms: { status: 'ready', terms: late } });
    await renderWithI18n(<Host initial={p} />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Other' }));
    expect(screen.getByRole('radio', { name: 'Other' })).toBeChecked();
    await act(() => show({ ...p, visible: false }));
    await act(() => show({ ...p, visible: true }));
    expect(screen.getByRole('radio', { name: 'Other' })).not.toBeChecked();
  });

  it('cannot cancel before the terms come', async () => {
    const p = props({ terms: { status: 'loading' } });
    await renderWithI18n(<DriverCancelSheet {...p} />);
    const confirm = screen.getByRole('button', { name: /^Cancel trip/ });
    expect(confirm).toBeDisabled();
    expect(screen.queryByText(NOTICE_2)).toBeNull();
  });

  it('shows terms that could not be read as a failure with Try again, and cannot cancel', async () => {
    const p = props({ terms: { status: 'error', error: { code: 'network', params: {} } } });
    await renderWithI18n(<DriverCancelSheet {...p} />);
    expect(screen.getByRole('button', { name: /^Cancel trip/ })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: /Try again/ }));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows a refused cancel, and is busy while the cancel runs', async () => {
    await renderWithI18n(
      <DriverCancelSheet {...props({ submitting: true, error: 'Something went wrong.' })} />,
    );
    expect(screen.getByText('Something went wrong.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Cancel trip/ })).toBeBusy();
    expect(screen.getByRole('button', { name: 'Keep my trip' })).toBeDisabled();
  });

  describe('removing one passenger (B36)', () => {
    it('asks "Remove {name}?" and says that person will be told', async () => {
      await renderWithI18n(<DriverCancelSheet {...props({ passenger: 'Léa Azar' })} />);
      expect(screen.getByRole('header', { name: 'Remove Léa Azar?' })).toBeOnTheScreen();
      expect(screen.getByText('Léa Azar will be told.')).toBeOnTheScreen();
      expect(screen.queryByText(NOTICE_2)).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Remove passenger: Léa Azar will be told.' }),
      ).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Keep passenger' })).toBeOnTheScreen();
    });

    it('still asks for the reason on a late removal, and sends it', async () => {
      const onConfirm = jest.fn();
      await renderWithI18n(
        <DriverCancelSheet
          {...props({ passenger: 'Léa Azar', terms: { status: 'ready', terms: late }, onConfirm })}
        />,
      );
      expect(screen.getByText(LATE)).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('radio', { name: 'Illness' }));
      await fireEvent.press(screen.getByRole('button', { name: /^Remove passenger: / }));
      expect(onConfirm).toHaveBeenCalledWith({ reasonCode: 'illness', reasonText: '' });
    });
  });
});
