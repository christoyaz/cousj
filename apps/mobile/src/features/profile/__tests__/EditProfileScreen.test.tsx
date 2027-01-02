// M44, Edit profile (05 M44 as amended by S0-124 and S0-124b; the S11-Profile board; a11y annotations M44):
// "From your USJ account", the full name and the USJ e-mail, read-only with a lock; "Your rides · only you
// see these", the Home row. No role field and no Verified line (S0-19, S0-35).
import { fireEvent, screen, within } from '@testing-library/react-native';
import { StyleSheet, type TextStyle } from 'react-native';
import { glyphOf } from '../../../test/glyph';
import { renderWithI18n, spokenTexts } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { EditProfileScreen, type EditProfileScreenProps } from '../index';

// The feature's index also exports ProfileTab, whose shell reads the boot gate (its cache is AsyncStorage) and
// registers push at each boot (B25): AsyncStorage's mock and a registrar that does nothing (test/push-stub.ts).
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock(
  '../../../lib/push-native',
  () => jest.requireActual<{ pushNativeStub: object }>('../../../test/push-stub').pushNativeStub,
);

const MAYA: EditProfileScreenProps = {
  fullName: 'Maya Khoury',
  email: 'maya.khoury@net.demo.usj.test',
  homeLabel: 'Jal el Dib, near Sagesse school',
  onEditHome: jest.fn(),
};

describe('EditProfileScreen (M44)', () => {
  it('draws the initials at 80 dp, as the board and the Profile tab do', async () => {
    await renderWithI18n(<EditProfileScreen {...MAYA} />);
    const avatar = screen.getByTestId('profile-edit-avatar', { includeHiddenElements: true });
    expect(StyleSheet.flatten(avatar.props.style)).toMatchObject({ width: 80, height: 80 });
  });

  it('closes each locked row with a hairline inside the gutters, the rows close together', async () => {
    await renderWithI18n(<EditProfileScreen {...MAYA} />);
    for (const name of ['Full name, Maya Khoury', 'USJ e-mail, maya.khoury@net.demo.usj.test']) {
      const row = screen.getByLabelText(name);
      expect(StyleSheet.flatten(row.props.style)).toMatchObject({ minHeight: 56 });
      expect(StyleSheet.flatten(row.props.style)).toMatchObject({
        borderBottomWidth: 1,
        marginHorizontal: 16,
      });
    }
  });

  it('"From your USJ account": the full name and the USJ e-mail under their labels', async () => {
    await renderWithI18n(<EditProfileScreen {...MAYA} />);
    expect(screen.getByRole('header', { name: 'From your USJ account' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Full name, Maya Khoury')).toBeOnTheScreen();
    expect(screen.getByLabelText('USJ e-mail, maya.khoury@net.demo.usj.test')).toBeOnTheScreen();
  });

  it('each read-only field is one accessibility element, its label and value read together', async () => {
    await renderWithI18n(<EditProfileScreen {...MAYA} />);
    for (const [name, value] of [
      ['Full name, Maya Khoury', 'Maya Khoury'],
      ['USJ e-mail, maya.khoury@net.demo.usj.test', 'maya.khoury@net.demo.usj.test'],
    ] as const) {
      const field = screen.getByLabelText(name);
      expect(field.props.accessible).toBe(true);
      expect(within(field).getByText(value)).toBeOnTheScreen();
    }
  });

  it('the name and the e-mail are read-only: no input holds them', async () => {
    await renderWithI18n(<EditProfileScreen {...MAYA} />);
    expect(screen.getByText('Maya Khoury')).toBeOnTheScreen();
    expect(screen.getByText('maya.khoury@net.demo.usj.test')).toBeOnTheScreen();
    expect(screen.queryByDisplayValue('Maya Khoury')).toBeNull();
    expect(screen.queryByDisplayValue('maya.khoury@net.demo.usj.test')).toBeNull();
    expect(screen.queryByRole('button', { name: /Maya Khoury/u })).toBeNull();
  });

  it('draws a lock beside each read-only value, hidden from the screen reader', async () => {
    const lock = await glyphOf('held');
    await renderWithI18n(<EditProfileScreen {...MAYA} />);
    expect(screen.getAllByText(lock, { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.queryByText(lock)).toBeNull();
  });

  it('the Home row is a 48 dp button named with the place, and opens the pin', async () => {
    const onEditHome = jest.fn();
    await renderWithI18n(<EditProfileScreen {...MAYA} onEditHome={onEditHome} />);
    expect(
      screen.getByRole('header', { name: 'Your rides · only you see these' }),
    ).toBeOnTheScreen();
    const home = screen.getByRole('button', { name: 'Home, Jal el Dib, near Sagesse school' });
    expectTouchTarget(home);
    await fireEvent.press(home);
    expect(onEditHome).toHaveBeenCalledTimes(1);
  });

  // The S11-Profile board: "Home" small and muted over the place, like the read-only fields, then a chevron.
  it('the Home row draws its label over the place, styled as the fields are, with a chevron', async () => {
    const chevron = await glyphOf('chevron.next');
    await renderWithI18n(<EditProfileScreen {...MAYA} />);
    const size = (text: string) =>
      StyleSheet.flatten(screen.getByText(text).props.style as TextStyle).fontSize;
    expect(size('Home')).toBe(size('Full name'));
    expect(size('Jal el Dib, near Sagesse school')).toBe(size('Maya Khoury'));
    const home = screen.getByRole('button', { name: 'Home, Jal el Dib, near Sagesse school' });
    expect(within(home).getByText(chevron, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('with no home set, the row is named "Home" alone', async () => {
    await renderWithI18n(<EditProfileScreen {...MAYA} homeLabel={null} />);
    expect(screen.getByRole('button', { name: 'Home' })).toBeOnTheScreen();
  });

  it('reads in the annotated order, with no role field and no Verified line', async () => {
    await renderWithI18n(<EditProfileScreen {...MAYA} />);
    expect(spokenTexts()).toEqual([
      'From your USJ account',
      'Full name',
      'Maya Khoury',
      'USJ e-mail',
      'maya.khoury@net.demo.usj.test',
      'Your rides · only you see these',
      'Home',
      'Jal el Dib, near Sagesse school',
    ]);
  });

  it('shows no hard-coded text under the pseudo-locale (05 §13.2)', async () => {
    await renderWithI18n(<EditProfileScreen {...MAYA} />, { pseudo: true });
    const data = new Set([MAYA.fullName, MAYA.email, MAYA.homeLabel]);
    const texts = spokenTexts();
    expect(texts.length).toBeGreaterThanOrEqual(8);
    for (const text of texts) {
      expect(data.has(text) || /^\[[^A-Za-z]*\]$/u.test(text)).toBe(true);
    }
  });
});

describe('EditProfileScreen: the Car row (05 S0-129)', () => {
  it('names the default car and opens My cars', async () => {
    const onEditCar = jest.fn();
    await renderWithI18n(
      <EditProfileScreen {...MAYA} carLabel="Zephyrine Moulin, Grey" onEditCar={onEditCar} />,
    );
    const row = screen.getByRole('button', { name: 'Car, Zephyrine Moulin, Grey' });
    expectTouchTarget(row);
    await fireEvent.press(row);
    expect(onEditCar).toHaveBeenCalledTimes(1);
  });

  it('is "Car" alone with no car, under the section even with no Home row', async () => {
    await renderWithI18n(
      <EditProfileScreen {...MAYA} onEditHome={undefined} onEditCar={jest.fn()} />,
    );
    expect(
      screen.getByRole('header', { name: 'Your rides · only you see these' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Car' })).toBeOnTheScreen();
  });

  it('is not drawn while the extra is off', async () => {
    await renderWithI18n(<EditProfileScreen {...MAYA} />);
    expect(screen.queryByRole('button', { name: /^Car/u })).toBeNull();
  });
});
