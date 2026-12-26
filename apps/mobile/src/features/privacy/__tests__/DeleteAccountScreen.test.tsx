// M61, Delete my account (05 M61; B43): a pure screen. It says what happens at once and what happens by day 10
// before the member confirms; what still runs (a trip in progress, an open dispute) is listed and does not block
// the button (S0-143); the button stays off until the typed USJ e-mail matches the account's, whatever its case.
// What each action does is the caller's. The data is fictitious.
import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { TopOffset } from '../../../ui/RibbonFrame';
import { DeleteAccountScreen, type DeleteAccountScreenProps } from '../screens/DeleteAccountScreen';

const TRIP = 'a2800000-0000-4000-8000-000000000001';
const DISPUTE = 'a3800000-0000-4000-8000-0000000000d1';

function props(over: Partial<DeleteAccountScreenProps> = {}): DeleteAccountScreenProps {
  return {
    state: { status: 'ready', email: 'maya.k@usj.test', blockers: [] },
    typed: '',
    busy: false,
    onType: jest.fn(),
    onDelete: jest.fn(),
    onBack: jest.fn(),
    onRetry: jest.fn(),
    onHelp: jest.fn(),
    ...over,
  };
}

describe('DeleteAccountScreen (M61)', () => {
  it('says what happens at once and by day 10, before any confirmation', async () => {
    await renderWithI18n(<DeleteAccountScreen {...props()} />);
    expect(screen.getByRole('header', { name: 'Delete my account' })).toBeOnTheScreen();
    expect(screen.getByText('What happens right away')).toBeOnTheScreen();
    expect(screen.getByText('You are signed out on every phone.')).toBeOnTheScreen();
    expect(
      screen.getByText(/Rides you offer that have not started are cancelled/u),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(/Seats you booked that have not started are cancelled/u),
    ).toBeOnTheScreen();
    expect(screen.getByText('Not before day 7, by day 10')).toBeOnTheScreen();
    expect(
      screen.getByText(
        /These stay without your name: finished trips and bookings, reports and disagreements/u,
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText(/or you are banned, we keep a one-way code/u)).toBeOnTheScreen();
    expect(
      screen.getByText(
        /Your consent records, without your name, stay marked withdrawn for 12 months as proof/u,
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText(/makes it later, only until that ends/u)).toBeOnTheScreen();
    expect(screen.getByText('It cannot be undone.')).toBeOnTheScreen();
  });

  it('keeps Delete my account off until the typed USJ e-mail matches, in any case', async () => {
    const onDelete = jest.fn();
    function Typing() {
      const [typed, setTyped] = useState('');
      return <DeleteAccountScreen {...props({ typed, onType: setTyped, onDelete })} />;
    }
    await renderWithI18n(<Typing />);
    const field = screen.getByLabelText('Type your USJ e-mail to confirm');
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeDisabled();
    await fireEvent.changeText(field, 'maya.k@usj.tes');
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeDisabled();
    await fireEvent.changeText(field, ' Maya.K@USJ.test ');
    const button = screen.getByRole('button', { name: 'Delete my account' });
    expect(button).toBeEnabled();
    await fireEvent.press(button);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('never enables Delete when the account has no e-mail to match, whatever is typed', async () => {
    await renderWithI18n(
      <DeleteAccountScreen
        {...props({ state: { status: 'ready', email: '  ', blockers: [] }, typed: '   ' })}
      />,
    );
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeDisabled();
  });

  it('lists what still runs, and does not let it block the button', async () => {
    const p = props({
      typed: 'maya.k@usj.test',
      state: {
        status: 'ready',
        email: 'maya.k@usj.test',
        blockers: [
          { kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' },
          { kind: 'open_dispute', id: DISPUTE, action: 'wait_for_staff' },
        ],
      },
    });
    await renderWithI18n(<DeleteAccountScreen {...p} />);
    expect(screen.getByText('Still going on')).toBeOnTheScreen();
    expect(screen.getByText(/A trip you are on is in progress/u)).toBeOnTheScreen();
    expect(screen.getByText(/A disagreement you are part of is still open/u)).toBeOnTheScreen();
    expect(screen.getByText(/Your account is still deleted by day 10/u)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeEnabled();
  });

  // The student's yes of Thu 24 Dec 2026 (16:33 Beirut): these sentences are exact, so the test holds the whole of each.
  it('shows the student-approved sentences word for word', async () => {
    const p = props({
      state: {
        status: 'ready',
        email: 'maya.k@usj.test',
        blockers: [{ kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' }],
      },
    });
    await renderWithI18n(<DeleteAccountScreen {...p} />);
    expect(
      screen.getByText('A trip you are on is in progress. Your account is deleted after it ends.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        'A trip you are on right now keeps going until it ends; if you drive it, you can finish it.',
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        'If a report about you is still open, a suspension is still running or you are banned, we keep a one-way code, with no name and no e-mail, so a new account cannot start while it stands.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('You may be asked to sign in again to confirm.')).toBeOnTheScreen();
  });

  it('says it is working and takes no second press while the request runs', async () => {
    const p = props({ typed: 'maya.k@usj.test', busy: true });
    await renderWithI18n(<DeleteAccountScreen {...p} />);
    const button = screen.getByRole('button', { name: 'Delete my account' });
    await fireEvent.press(button);
    expect(p.onDelete).not.toHaveBeenCalled();
  });

  it('shows S-LOAD while it reads', async () => {
    await renderWithI18n(<DeleteAccountScreen {...props({ state: { status: 'loading' } })} />);
    expect(await screen.findByTestId('privacy-delete-loading')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Delete my account' })).toBeNull();
  });

  it('shows S-ERR with Try again and Get help', async () => {
    const failed = props({
      state: { status: 'error', text: 'No connection. Check your network and try again.' },
    });
    await renderWithI18n(<DeleteAccountScreen {...failed} />);
    expect(screen.getByText('No connection. Check your network and try again.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(failed.onRetry).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(failed.onHelp).toHaveBeenCalledTimes(1);
  });

  it('goes back from the bar', async () => {
    const p = props();
    await renderWithI18n(<DeleteAccountScreen {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(p.onBack).toHaveBeenCalledTimes(1);
  });
});

describe('DeleteAccountScreen and the keyboard', () => {
  it.each(['android', 'ios'] as const)('on %s pads the page above the keyboard', async (os) => {
    const before = Platform.OS;
    Platform.OS = os;
    const draw = jest.spyOn(KeyboardAvoidingView.prototype, 'render');
    await renderWithI18n(<DeleteAccountScreen {...props()} />);
    Platform.OS = before;
    const view = draw.mock.contexts.at(-1) as { props: { behavior?: string } };
    expect(view.props.behavior).toBe('padding');
    draw.mockRestore();
  });
});

describe('DeleteAccountScreen under the ribbon', () => {
  // Without it the keyboard covers part of the delete button on the builds that carry the ribbon.
  it('counts what the ribbon takes when it clears the keyboard (05 §4.7)', async () => {
    const draw = jest.spyOn(KeyboardAvoidingView.prototype, 'render');
    await renderWithI18n(
      <TopOffset.Provider value={72}>
        <DeleteAccountScreen {...props()} />
      </TopOffset.Provider>,
    );
    const view = draw.mock.contexts.at(-1) as { props: { keyboardVerticalOffset?: number } };
    expect(view.props.keyboardVerticalOffset).toBe(72);
    draw.mockRestore();
  });
});
