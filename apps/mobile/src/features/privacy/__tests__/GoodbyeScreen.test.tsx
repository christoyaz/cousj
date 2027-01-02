// The page after a scheduled deletion (05 M61, as built; B43): the member is already signed out on this phone. It
// says the account is being deleted and when it will be gone, and has one button that goes to the sign-in page.
// A missing or unreadable date leaves the date out rather than showing a wrong one. The data is fictitious.
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { GoodbyeScreen } from '../screens/GoodbyeScreen';

describe('GoodbyeScreen', () => {
  it('shows the due date and a Done button', async () => {
    const onDone = jest.fn();
    await renderWithI18n(<GoodbyeScreen due="2027-01-03T09:00:00+00:00" onDone={onDone} />);
    expect(screen.getByRole('header', { name: 'Your account is being deleted' })).toBeOnTheScreen();
    expect(
      screen.getByText(
        /You are signed out\. Your account is deleted by Sun 3 Jan.*, or later if a trip, a seat under a disagreement or a late arrival or no-show that can still be contested is not over yet\. It is never deleted before the seventh day\.$/u,
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it.each([[undefined], [''], ['not a date']])('leaves the date out for %p', async (due) => {
    await renderWithI18n(<GoodbyeScreen due={due} onDone={jest.fn()} />);
    expect(
      screen.getByText('You are signed out. Your account is being deleted.'),
    ).toBeOnTheScreen();
  });

  // Run 53022163681: at 200 % text on 360 x 640 the button was off the page, with nothing to scroll.
  it('scrolls, so the button can be reached at large text', async () => {
    await renderWithI18n(<GoodbyeScreen onDone={jest.fn()} />);
    expect(screen.getByTestId('privacy-goodbye').type).toBe('RCTScrollView');
  });
});
