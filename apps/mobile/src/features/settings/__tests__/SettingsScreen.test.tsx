// M64 Settings (05 M64 as amended by S0-125; B26): two groups, "On this phone" (Notifications and Location with
// the phone's state, Navigation app, Language) and "About CoUSJ" (Privacy notice, About). Emergency numbers is
// X5's and stays out while its flag is off. Queried by role and name.
import { tokens } from '@cousj/design-tokens';
import type { TextStyle, ViewStyle } from 'react-native';
import { StyleSheet } from 'react-native';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { glyphOf } from '../../../test/glyph';
import { SettingsScreen, type SettingsScreenProps } from '../screens/SettingsScreen';

jest.mock('../../../lib/buildInfo', () => ({
  getBuildInfo: () => ({ version: '1.0.0', build: '1', commit: null, environment: null }),
}));

function props(over: Partial<SettingsScreenProps> = {}): SettingsScreenProps {
  return {
    notifications: 'on',
    location: 'on',
    navApp: null,
    android: true,
    onOpenPhoneSettings: jest.fn(),
    onChooseNavApp: jest.fn(),
    onOpen: jest.fn(),
    onBack: jest.fn(),
    ...over,
  };
}

const hidden = { includeHiddenElements: true } as const;

describe('SettingsScreen (M64)', () => {
  it('has the title, a Back button and the two groups as headers', async () => {
    const p = props();
    await renderWithI18n(<SettingsScreen {...p} />);
    expect(screen.getByRole('header', { name: 'Settings' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'On this phone' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'About CoUSJ' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(p.onBack).toHaveBeenCalledTimes(1);
  });

  it('shows the phone state of Notifications and Location, and opens the phone settings', async () => {
    const p = props({ notifications: 'off', location: 'on' });
    await renderWithI18n(<SettingsScreen {...p} />);
    const notifications = screen.getByRole('button', {
      name: 'Notifications, Off. Open settings to change it',
    });
    expect(screen.getByRole('button', { name: 'Location, On' })).toBeOnTheScreen();
    await fireEvent.press(notifications);
    expect(p.onOpenPhoneSettings).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Location, On' }));
    expect(p.onOpenPhoneSettings).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['undetermined', 'Notifications, Not asked yet. Open settings to change it'],
    ['unknown', 'Notifications, See your phone settings'],
    [null, 'Notifications, Checking'],
  ] as const)('reads the notifications state %s as "%s"', async (state, name) => {
    await renderWithI18n(<SettingsScreen {...props({ notifications: state })} />);
    expect(screen.getByRole('button', { name })).toBeOnTheScreen();
  });

  it('shows Navigation app as "Ask each time" until one is chosen, then the chosen app', async () => {
    await renderWithI18n(<SettingsScreen {...props()} />);
    expect(screen.getByRole('button', { name: 'Navigation app, Ask each time' })).toBeOnTheScreen();
    await screen.unmount();
    await renderWithI18n(<SettingsScreen {...props({ navApp: 'waze' })} />);
    expect(screen.getByRole('button', { name: 'Navigation app, Waze' })).toBeOnTheScreen();
  });

  it('takes the page behind the app choice away from the screen reader (a11y P9)', async () => {
    await renderWithI18n(<SettingsScreen {...props({ navApp: 'waze' })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Navigation app, Waze' }));
    expect(screen.queryByRole('button', { name: 'Navigation app, Waze' })).toBeNull();
  });

  it('closes the app choice from its Close button, changing nothing', async () => {
    const p = props({ navApp: 'waze' });
    await renderWithI18n(<SettingsScreen {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Navigation app, Waze' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('radio')).toBeNull();
    expect(p.onChooseNavApp).not.toHaveBeenCalled();
  });

  it('opens the app choice: four radios on Android, the chosen one checked; choosing saves and closes', async () => {
    const p = props({ navApp: 'waze' });
    await renderWithI18n(<SettingsScreen {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Navigation app, Waze' }));
    expect(screen.getByRole('header', { name: 'Navigation app' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Navigation app' })).toHaveProp(
      'testID',
      'sheet-title',
    );
    const names = screen
      .getAllByRole('radio')
      .map((radio) => String(radio.props.accessibilityLabel));
    expect(names).toEqual(['Google Maps', 'Waze', 'Other app', 'Ask each time']);
    expect(screen.getByRole('radio', { name: 'Waze', checked: true })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Google Maps', checked: false })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Google Maps' }));
    expect(p.onChooseNavApp).toHaveBeenCalledWith('google_maps');
    expect(screen.queryByRole('radio', { name: 'Waze' })).toBeNull();
  });

  it('"Ask each time" clears the choice; without Android there is no "Other app"', async () => {
    const p = props({ navApp: 'google_maps', android: false });
    await renderWithI18n(<SettingsScreen {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Navigation app, Google Maps' }));
    expect(screen.queryByRole('radio', { name: 'Other app' })).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: 'Ask each time' }));
    expect(p.onChooseNavApp).toHaveBeenCalledWith(null);
  });

  it('says the stop locations go to the chosen app, in the choice', async () => {
    await renderWithI18n(<SettingsScreen {...props()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Navigation app, Ask each time' }));
    expect(screen.getByText('The stop locations go to the app you choose.')).toBeOnTheScreen();
  });

  it('shows Language as a read-only line, not a button', async () => {
    await renderWithI18n(<SettingsScreen {...props()} />);
    expect(screen.getByLabelText('Language, English, More languages later')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Language/u })).toBeNull();
  });

  it('opens the Privacy notice and About from the second group', async () => {
    const p = props();
    await renderWithI18n(<SettingsScreen {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Privacy notice' }));
    expect(p.onOpen).toHaveBeenLastCalledWith('privacyNotice');
    await fireEvent.press(
      screen.getByRole('button', { name: 'About, Version 1.0.0 · licences · map credits' }),
    );
    expect(p.onOpen).toHaveBeenLastCalledWith('about');
  });

  it('has no Emergency numbers row (X5, flag off), no Help, no Sign out, no role', async () => {
    await renderWithI18n(<SettingsScreen {...props()} />);
    for (const name of [/Emergency/u, /Help/u, /Sign out/u, /Charter/u]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    const about = within(screen.getByTestId('settings-about-group'));
    expect(about.getAllByRole('button')).toHaveLength(2);
  });

  it('shows Emergency numbers only while X5 is on', async () => {
    const off = await renderWithI18n(<SettingsScreen {...props()} />);
    expect(screen.queryByRole('button', { name: /Emergency numbers/ })).not.toBeOnTheScreen();
    await off.unmount();
    const p = props({ emergency: true });
    await renderWithI18n(<SettingsScreen {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: /Emergency numbers/ }));
    expect(p.onOpen).toHaveBeenCalledWith('emergency');
  });
});

describe('SettingsScreen, the navigation app choices (07 §9.4)', () => {
  it('gives every choice 48 dp to touch', async () => {
    // The chip is 32 dp with 8 dp of slop, which Android clips at the group's edge: the group gives it room
    // above and below, and 16 dp between rows keeps one row's slop off the next (07 §9.4).
    await renderWithI18n(<SettingsScreen {...props()} />);
    await fireEvent.press(screen.getByRole('button', { name: /^Navigation app/u }));
    const style = StyleSheet.flatten(
      screen.getByTestId('settings-navApp-group').props.style as ViewStyle,
    );
    expect(style).toMatchObject({ paddingVertical: 8, gap: 16 });
  });
});

describe('SettingsScreen as the M64 board draws it', () => {
  it('has a navy title, rows with a divider under each, and Language laid out as a row', async () => {
    await renderWithI18n(<SettingsScreen {...props()} />);
    const style = (node: { props: Record<string, unknown> }) =>
      StyleSheet.flatten(node.props['style'] as ViewStyle & { color?: string });
    expect(style(screen.getByRole('header', { name: 'Settings' })).color).toBe(
      tokens.color.sys.primary,
    );
    // The board's rows are inset 16 dp from both edges, and so are their lines.
    expect(screen.getByTestId('settings-row-location-divider', hidden)).toHaveStyle({
      marginStart: 16,
      marginEnd: 16,
      height: 1,
    });
    expect(style(screen.getByTestId('settings-language'))).toMatchObject({
      flexDirection: 'row',
    });
    // Under the row, not a column of it (it would be 0 wide there).
    expect(
      within(screen.getByTestId('settings-language')).queryByTestId(
        'settings-language-divider',
        hidden,
      ),
    ).toBeNull();
    expect(screen.getByTestId('settings-language-divider', hidden)).toHaveStyle({
      marginStart: 16,
      marginEnd: 16,
      height: 1,
    });
    expect(screen.getByText('English · More languages later')).toBeOnTheScreen();
  });

  it('draws each row the icon of the M64 board, in the text colour', async () => {
    const rows = [
      ['settings-row-location', await glyphOf('spot')],
      ['settings-row-privacyNotice', await glyphOf('document')],
      ['settings-row-about', await glyphOf('status.info')],
    ] as const;
    await renderWithI18n(<SettingsScreen {...props()} />);
    for (const [row, mark] of rows) {
      const glyph = within(screen.getByTestId(row)).getByText(mark, {
        includeHiddenElements: true,
      });
      expect(StyleSheet.flatten(glyph.props.style as TextStyle).color).toBe(
        tokens.color.sys.onSurface,
      );
    }
  });
});
