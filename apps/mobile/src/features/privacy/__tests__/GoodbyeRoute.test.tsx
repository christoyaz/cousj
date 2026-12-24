// The goodbye route (`auth/goodbye`, 05 §3.2; B43) reads the due date from the route's params and sends Done to
// the sign-in page. Route files only re-export (05 §2): the test renders the real file.
import { renderRouter, screen, fireEvent } from 'expo-router/testing-library';
import Goodbye from '../../../app/auth/goodbye';
import { TestRootLayout } from '../../../test/TestRootLayout';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

function Welcome() {
  return null;
}

describe('auth/goodbye', () => {
  it('shows the date of the param and leaves for the sign-in page on Done', async () => {
    const rendered = renderRouter(
      { _layout: TestRootLayout, 'auth/goodbye': Goodbye, welcome: Welcome },
      { initialUrl: '/auth/goodbye?due=2027-01-03T09%3A00%3A00%2B00%3A00' },
    );
    // Awaiting the thenable itself would give the render result without getPathname.
    await rendered;
    expect(
      await screen.findByText(
        /Your account is deleted by Sun 3 Jan, or later if a trip.*It is never deleted before the seventh day\./u,
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(rendered.getPathname()).toBe('/welcome');
  });
});
