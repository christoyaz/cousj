// M44's Faculty (05 M44, S0-36; required, with no "None": 02 S0-124b): a radio group of chips, each faculty by its
// name; the chosen one is checked; the hint says where it is shown. A group that has not loaded is a
// placeholder, a failed one S-ERR with Try again. With no `faculty` prop the screen draws none, and with no
// `onEditHome` it draws no Home row and no "Your rides" heading (no home pin is stored yet). Fictitious data.
import type { ViewStyle } from 'react-native';
import { StyleSheet } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { EditProfileScreen, type EditProfileScreenProps } from '../index';

// The profile barrel also holds the routes, which reach the app's client and its AsyncStorage session store
// (B24): AsyncStorage's own Jest stand-in, as the onboarding screens' suites take it. Nothing here calls it.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const BASE: EditProfileScreenProps = {
  fullName: 'Maya Khoury',
  email: 'maya.khoury@net.demo.usj.test',
};
const OPTIONS = [
  { code: 'FTEST', name: 'Faculty of Testing' },
  { code: 'SFIX', name: 'School of Fixtures' },
] as const;

function ready(selected: string | null, onSelect = jest.fn()): EditProfileScreenProps {
  return { ...BASE, faculty: { status: 'ready', options: OPTIONS, selected, onSelect } };
}

describe('EditProfileScreen: Faculty', () => {
  it('lists each faculty as a radio, the current one checked, and no None (02 S0-124b)', async () => {
    await renderWithI18n(<EditProfileScreen {...ready('SFIX')} />);
    expect(screen.getByRole('header', { name: 'Faculty' })).toBeOnTheScreen();
    expect(screen.queryByRole('radio', { name: 'None' })).toBeNull();
    expect(
      screen.getByRole('radio', { name: 'Faculty of Testing', checked: false }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('radio', { name: 'School of Fixtures', checked: true }),
    ).toBeOnTheScreen();
  });

  it('checks nothing when the member has no faculty', async () => {
    await renderWithI18n(<EditProfileScreen {...ready(null)} />);
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
  });

  it('says where the faculty shows: the profile and the person card only', async () => {
    await renderWithI18n(<EditProfileScreen {...ready(null)} />);
    expect(
      screen.getByText(
        'Shown on your profile and, to people you ride with, on your person card only. Never on trip cards, the map or search results.',
      ),
    ).toBeOnTheScreen();
  });

  it('choosing a faculty tells the caller; the chosen chip is not toggled off', async () => {
    const onSelect = jest.fn();
    await renderWithI18n(<EditProfileScreen {...ready('SFIX', onSelect)} />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Faculty of Testing' }));
    expect(onSelect).toHaveBeenLastCalledWith('FTEST');
    onSelect.mockClear();
    await fireEvent.press(screen.getByRole('radio', { name: 'School of Fixtures' }));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('each chip is a 48 dp target', async () => {
    await renderWithI18n(<EditProfileScreen {...ready(null)} />);
    expectTouchTarget(screen.getByRole('radio', { name: 'Faculty of Testing' }));
  });

  it('while the list loads: a placeholder, and no chip', async () => {
    await renderWithI18n(<EditProfileScreen {...BASE} faculty={{ status: 'loading' }} />);
    expect(screen.getByRole('header', { name: 'Faculty' })).toBeOnTheScreen();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it("a failed list is S-ERR with the caller's line; Try again calls back", async () => {
    const onRetry = jest.fn();
    await renderWithI18n(
      <EditProfileScreen
        {...BASE}
        faculty={{
          status: 'error',
          text: 'No connection.',
          retrying: false,
          onRetry,
          onHelp: jest.fn(),
        }}
      />,
    );
    expect(screen.getByText('No connection.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('with no faculty prop there is no faculty section; with no onEditHome, no Home row or heading', async () => {
    await renderWithI18n(<EditProfileScreen {...BASE} />);
    expect(screen.queryByRole('header', { name: 'Faculty' })).toBeNull();
    expect(screen.queryByRole('header', { name: 'Your rides · only you see these' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Home/u })).toBeNull();
    expect(screen.getByRole('header', { name: 'From your USJ account' })).toBeOnTheScreen();
  });
});

describe('EditProfileScreen: the faculty chips (07 §9.4)', () => {
  it('gives every chip 48 dp to touch', async () => {
    // The chip is 32 dp with 8 dp of slop, which Android clips at the group's edge: the group gives it room
    // above and below, and 16 dp between rows keeps one row's slop off the next (07 §9.4).
    await renderWithI18n(<EditProfileScreen {...ready('SFIX')} />);
    const style = StyleSheet.flatten(
      screen.getByTestId('profile-edit-faculty-group').props.style as ViewStyle,
    );
    expect(style).toMatchObject({ paddingVertical: 8, rowGap: 16 });
  });
});
