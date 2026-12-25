// The page for a member whose deletion is scheduled (03 §3.18, 05 boot gate; B43): the date the server gave, the
// sentence about what is kept when a suspension or a report is still open (the privacy notice's wording), a way to
// finish a trip still being driven, and Sign out. Data is fictitious.
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { DeletionScheduledScreen } from '../screens/DeletionScheduledScreen';

const DUE = '2027-01-03T09:00:00+00:00';

describe('DeletionScheduledScreen', () => {
  it("says the account is being deleted, by the server's date, and what is kept when a matter is open", async () => {
    await renderWithI18n(
      <DeletionScheduledScreen
        dueAt={DUE}
        tripId={null}
        busy={false}
        tripCheckFailed={false}
        onRetry={jest.fn()}
        onOpenTrip={jest.fn()}
        onSignOut={jest.fn()}
      />,
    );
    expect(screen.getByRole('header', { name: 'Your account is being deleted' })).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Your account is deleted by Sun 3 Jan, or later if a trip, a seat under a disagreement or a late arrival or no-show that can still be contested is not over yet. It is never deleted before the seventh day.',
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        'If a report about you is still open, a suspension is still running or you are banned, we keep a one-way code, with no name and no e-mail, so a new account cannot start while it stands.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Open my trip' })).toBeNull();
  });

  it('offers the trip still being driven, and signs out', async () => {
    const onOpenTrip = jest.fn();
    const onSignOut = jest.fn();
    await renderWithI18n(
      <DeletionScheduledScreen
        dueAt={DUE}
        tripId="a2800000-0000-4000-8000-000000000001"
        busy={false}
        tripCheckFailed={false}
        onRetry={jest.fn()}
        onOpenTrip={onOpenTrip}
        onSignOut={onSignOut}
      />,
    );
    expect(
      screen.getByText(
        'A trip you are on right now keeps going until it ends; if you drive it, you can finish it.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Open my trip' }));
    expect(onOpenTrip).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('leaves Sign out off while it runs', async () => {
    await renderWithI18n(
      <DeletionScheduledScreen
        dueAt={DUE}
        tripId={null}
        busy
        tripCheckFailed={false}
        onRetry={jest.fn()}
        onOpenTrip={jest.fn()}
        onSignOut={jest.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeDisabled();
  });

  it('scrolls, so Sign out stays reachable at large text sizes (07 UI-8)', async () => {
    await renderWithI18n(
      <DeletionScheduledScreen
        dueAt={DUE}
        tripId={null}
        busy={false}
        tripCheckFailed={false}
        onRetry={jest.fn()}
        onOpenTrip={jest.fn()}
        onSignOut={jest.fn()}
      />,
    );
    expect(screen.getByTestId('privacy-scheduled').type).toBe('RCTScrollView');
  });

  it('says a running trip could not be checked, and offers Try again', async () => {
    const onRetry = jest.fn();
    await renderWithI18n(
      <DeletionScheduledScreen
        dueAt={DUE}
        tripId={null}
        busy={false}
        tripCheckFailed
        onRetry={onRetry}
        onOpenTrip={jest.fn()}
        onSignOut={jest.fn()}
      />,
    );
    expect(
      screen.getByText('We could not check whether a trip of yours is still running.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows no Try again when the check worked', async () => {
    await renderWithI18n(
      <DeletionScheduledScreen
        dueAt={DUE}
        tripId={null}
        busy={false}
        tripCheckFailed={false}
        onRetry={jest.fn()}
        onOpenTrip={jest.fn()}
        onSignOut={jest.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
