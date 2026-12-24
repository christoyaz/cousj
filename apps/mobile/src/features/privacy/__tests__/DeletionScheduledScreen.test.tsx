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
        onOpenTrip={jest.fn()}
        onSignOut={jest.fn()}
      />,
    );
    expect(screen.getByRole('header', { name: 'Your account is being deleted' })).toBeOnTheScreen();
    expect(
      screen.getByText(
        'It will be gone by Sun 3 Jan at the latest. Until then you cannot use CoUSJ.',
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(/still open on that day, the account is deleted all the same/u),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(/one-way code of it, with no name and no e-mail address/u),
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
        onOpenTrip={onOpenTrip}
        onSignOut={onSignOut}
      />,
    );
    expect(screen.getByText('You are still driving a trip. You can finish it.')).toBeOnTheScreen();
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
        onOpenTrip={jest.fn()}
        onSignOut={jest.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeDisabled();
  });
});
