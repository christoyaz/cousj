// M15, the Profile tab's content (05 M15 as amended by S0-124; the S11-Profile board; a11y annotations M15):
// the centred header (avatar, the full name with the check only when earned, the faculty, Edit profile), the
// Privacy and safety and App rows, and Sign out alone at the end. No role anywhere (S0-19, S0-37).
import { fireEvent, screen, within } from '@testing-library/react-native';
import { glyphOf } from '../../../test/glyph';
import { renderWithI18n, spokenTexts, visibleTexts } from '../../../test/render';
import { cousjTheme } from '../../../theme/theme';
import { expectTouchTarget } from '../../../test/touch-target';
import { ProfileScreen, type ProfileDestination, type ProfileScreenProps } from '../index';

// The feature's index also exports ProfileTab, whose shell reads the boot gate (its cache is AsyncStorage) and
// registers push at each boot (B25): AsyncStorage's mock and a registrar that does nothing (test/push-stub.ts).
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock(
  '../../../lib/push-native',
  () => jest.requireActual<{ pushNativeStub: object }>('../../../test/push-stub').pushNativeStub,
);

const MAYA: ProfileScreenProps = {
  fullName: 'Maya Khoury',
  verified: true,
  faculty: 'ESIB · Faculty of Engineering',
  onOpen: jest.fn(),
  onSignOut: jest.fn(),
};
const JAD: ProfileScreenProps = { ...MAYA, fullName: 'Jad Tannous', verified: false };

const ROWS: [string, ProfileDestination][] = [
  ['Edit profile', 'editProfile'],
  ['Privacy centre', 'privacyCentre'],
  ['Blocked members', 'blockedMembers'],
  ['My reports', 'myReports'],
  ['Settings', 'settings'],
  ['Help & contact', 'help'],
  ['Community charter', 'charter'],
];

describe('ProfileScreen (M15)', () => {
  it('verified: the name is read with "Verified" and the check is drawn after it', async () => {
    const check = await glyphOf('verified');
    await renderWithI18n(<ProfileScreen {...MAYA} />);
    expect(screen.getByLabelText('Maya Khoury, Verified')).toBeOnTheScreen();
    const drawn = visibleTexts();
    expect(drawn.indexOf(check)).toBe(drawn.indexOf('Maya Khoury') + 1);
    // Read once, in the name: the check itself is hidden from the screen reader.
    expect(screen.queryByText(check)).toBeNull();
  });

  // M15's board: a hairline between the header and the first group.
  it('draws an inset line 8 dp under Edit profile', async () => {
    await renderWithI18n(<ProfileScreen {...MAYA} />);
    const hidden = { includeHiddenElements: true };
    expect(screen.getByTestId('profile-edit-gap', hidden)).toHaveStyle({ height: 8 });
    expect(screen.getByTestId('profile-edit-divider', hidden)).toHaveStyle({
      marginStart: 16,
      marginEnd: 16,
      height: 1,
    });
  });

  it('not verified: the name alone, no check and no "New" tag', async () => {
    const check = await glyphOf('verified');
    await renderWithI18n(<ProfileScreen {...JAD} />);
    expect(screen.getByLabelText('Jad Tannous')).toBeOnTheScreen();
    expect(screen.queryByText(check, { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByText(/New/u)).toBeNull();
  });

  it('shows the faculty under the name only when the member added it', async () => {
    await renderWithI18n(<ProfileScreen {...MAYA} />);
    expect(screen.getByText('ESIB · Faculty of Engineering')).toBeOnTheScreen();
    await screen.unmount();
    await renderWithI18n(<ProfileScreen {...MAYA} faculty={null} />);
    expect(screen.queryByText('ESIB · Faculty of Engineering')).toBeNull();
  });

  it('titles its groups as headers, with no "Your rides" group while its extras are off', async () => {
    await renderWithI18n(<ProfileScreen {...MAYA} />);
    expect(screen.getByRole('header', { name: 'Privacy and safety' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'App' })).toBeOnTheScreen();
    expect(screen.queryByText('Your rides')).toBeNull();
  });

  it('draws the 80 dp avatar and a divider under each row, as the M15 board', async () => {
    await renderWithI18n(<ProfileScreen {...MAYA} />);
    expect(screen.getByTestId('avatar', { includeHiddenElements: true })).toHaveStyle({
      width: 80,
      height: 80,
    });
    expect(
      screen.getByTestId('profile-row-settings-divider', { includeHiddenElements: true }),
    ).toHaveStyle({ marginStart: 16, marginEnd: 16, height: 1 });
  });

  it.each(ROWS)('"%s" opens its page (%s)', async (name, destination) => {
    const onOpen = jest.fn();
    await renderWithI18n(<ProfileScreen {...MAYA} onOpen={onOpen} />);
    await fireEvent.press(screen.getByRole('button', { name }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(destination);
  });

  it('Sign out is the last control and only calls onSignOut', async () => {
    const onSignOut = jest.fn();
    const onOpen = jest.fn();
    await renderWithI18n(<ProfileScreen {...MAYA} onOpen={onOpen} onSignOut={onSignOut} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.at(-1)).toBe(screen.getByRole('button', { name: 'Sign out' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  // The S11-Profile board: a row with the logout icon and the label, both in red, no fill and no chevron.
  it('Sign out is a red row with the logout icon, no fill and no chevron', async () => {
    const [logout, chevron] = [await glyphOf('logout'), await glyphOf('chevron.next')];
    await renderWithI18n(<ProfileScreen {...MAYA} />);
    const row = screen.getByRole('button', { name: 'Sign out' });
    const hidden = { includeHiddenElements: true };
    expect(screen.getByText('Sign out')).toHaveStyle({ color: cousjTheme.colors.error });
    expect(within(row).getByText(logout, hidden)).toHaveStyle({ color: cousjTheme.colors.error });
    expect(within(row).queryByText(chevron, hidden)).toBeNull();
    expect(row.parent).not.toHaveStyle({ backgroundColor: cousjTheme.colors.error });
  });

  it('every control is at least 48 dp', async () => {
    await renderWithI18n(<ProfileScreen {...MAYA} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(ROWS.length + 1);
    buttons.forEach((button) => expectTouchTarget(button));
  });

  it('reads in the annotated order and shows no role or e-mail', async () => {
    await renderWithI18n(<ProfileScreen {...MAYA} />);
    expect(spokenTexts()).toEqual([
      'Maya Khoury',
      'ESIB · Faculty of Engineering',
      'Edit profile',
      'Privacy and safety',
      'Privacy centre',
      'Blocked members',
      'My reports',
      'App',
      'Settings',
      'Help & contact',
      'Community charter',
      'Sign out',
    ]);
  });

  it('shows no hard-coded text under the pseudo-locale (05 §13.2)', async () => {
    await renderWithI18n(<ProfileScreen {...MAYA} />, { pseudo: true });
    const data = new Set(['Maya Khoury', 'ESIB · Faculty of Engineering']);
    const texts = spokenTexts();
    expect(texts.length).toBeGreaterThanOrEqual(12);
    for (const text of texts) {
      expect(data.has(text) || /^\[[^A-Za-z]*\]$/u.test(text)).toBe(true);
    }
  });
});

describe('ProfileScreen: "Your impact" under Your rides (S0-130, X3)', () => {
  it('is not there, nor its group, with features.impact off', async () => {
    await renderWithI18n(<ProfileScreen {...MAYA} />);
    expect(screen.queryByText('Your rides')).toBeNull();
    expect(screen.queryByText('Your impact')).toBeNull();
  });

  it.each([
    [{ co2G: 7_300 }, 'Your impact, About 7.3 kg CO₂ saved'],
    [{ co2G: null }, 'Your impact, Not available yet'],
    [{}, 'Your impact'],
  ])('with %j reads "%s" and opens the page', async (impact, name) => {
    const onOpen = jest.fn();
    await renderWithI18n(<ProfileScreen {...MAYA} impact={impact} onOpen={onOpen} />);
    expect(screen.getByText('Your rides')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name }));
    expect(onOpen).toHaveBeenCalledWith('impact');
  });
});
