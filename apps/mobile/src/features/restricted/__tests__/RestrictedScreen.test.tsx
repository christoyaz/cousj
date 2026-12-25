// M09 "Account suspended" / "Account closed" (05 §5 M09, S0-82; the S4-Blocked F3 and F4 boards): a page in
// the first-run page's pattern. The headline, in grey the date and reason line and the cancelled-trips line,
// three rows with an icon and a chevron (Download my data, Delete my account, Help & contact) and Sign out,
// outlined, at the bottom. Only the reason's category is shown, from its code, never the moderator's own
// words (02), and no member role. A pure screen: the account state and the four actions are props. Test IDs
// are 05 §4.8's `restricted.<element>`.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, isHiddenFromAccessibility, screen } from '@testing-library/react-native';
import { glyphOf } from '../../../test/glyph';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { RestrictedScreen, type RestrictedScreenProps } from '../screens/RestrictedScreen';

// The screen takes PageHeadline from onboarding's index, which also exports M06's connected route, whose
// hooks load lib/supabase and its session store on AsyncStorage. AsyncStorage's own Jest stand-in (its
// native module is absent under Jest), as the storage suites do; nothing here reads or writes it.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const { sys } = tokens.color;
const SUSPENDED = 'Account suspended';
const CLOSED = 'Account closed';
const TRIPS = 'Upcoming trips and bookings were cancelled.';
const DOWNLOAD = 'Download my data';
const DELETE = 'Delete my account';
const HELP = 'Help & contact';
const SIGN_OUT = 'Sign out';
const ROWS = [DOWNLOAD, DELETE, HELP];

// 00:30 on Mon 12 Oct in Beirut (UTC+3 in October), still Sun 11 Oct in UTC: the date is Beirut's.
const UNTIL = '2026-10-11T21:30:00Z';
const UNTIL_TEXT = 'Mon 12 Oct';

function actions() {
  return {
    onDownloadData: jest.fn(),
    onDeleteAccount: jest.fn(),
    onHelp: jest.fn(),
    onSignOut: jest.fn(),
  };
}

const suspended = (reasonCode?: string): RestrictedScreenProps => ({
  status: 'suspended',
  suspendedUntil: UNTIL,
  ...(reasonCode === undefined ? {} : { reasonCode }),
  ...actions(),
});
const closed = (reasonCode?: string): RestrictedScreenProps => ({
  status: 'banned',
  ...(reasonCode === undefined ? {} : { reasonCode }),
  ...actions(),
});

const button = (name: string) => screen.getByRole('button', { name });
/** The words on screen, without the icon font's glyphs (private-use characters). */
const words = () => visibleTexts().filter((text) => !/^\p{Co}+$/u.test(text));

/** The grey lines under the headline, as S0-82 draws them. */
function expectGrey(text: string) {
  expect(screen.getByText(text)).toHaveStyle({
    fontSize: tokens.font.role.secondary.ios.fontSize,
    color: sys.onSurfaceVariant,
  });
}

describe('RestrictedScreen: M09 (S0-82)', () => {
  it('suspended, with a reason: the headline, the date and reason line, the trips line, the rows, Sign out', async () => {
    await renderWithI18n(<RestrictedScreen {...suspended('unsafe_driving')} />);
    const detail = `Until ${UNTIL_TEXT} · Reason: unsafe driving`;
    expect(words()).toEqual([SUSPENDED, detail, TRIPS, ...ROWS, SIGN_OUT]);
    expect(screen.getByRole('header', { name: SUSPENDED })).toHaveStyle({
      ...tokens.font.brand.headline,
      color: sys.primary,
    });
    expectGrey(detail);
    expectGrey(TRIPS);
    expect(screen.getByTestId('restricted.detail')).toHaveTextContent(detail);
    expect(screen.getByTestId('restricted.tripsCancelled')).toHaveTextContent(TRIPS);
  });

  it('suspended, with no reason: the line keeps the date only', async () => {
    await renderWithI18n(<RestrictedScreen {...suspended()} />);
    expect(words()).toEqual([SUSPENDED, `Until ${UNTIL_TEXT}`, TRIPS, ...ROWS, SIGN_OUT]);
    expectGrey(`Until ${UNTIL_TEXT}`);
    expect(screen.queryByText(/Reason/u)).toBeNull();
  });

  it.each([
    ['false_information', 'false information'],
    ['repeated_no_shows', 'repeated no-shows'],
    ['other', 'broke the community rules'],
  ])('says the category %s in words', async (code, said) => {
    await renderWithI18n(<RestrictedScreen {...closed(code)} />);
    expect(screen.getByTestId('restricted.detail')).toHaveTextContent(`Reason: ${said}`);
  });

  it('closed, with a reason: the reason only, no date', async () => {
    await renderWithI18n(<RestrictedScreen {...closed('harassment')} />);
    expect(words()).toEqual([CLOSED, 'Reason: harassment', TRIPS, ...ROWS, SIGN_OUT]);
    expect(screen.getByRole('header', { name: CLOSED })).toBeOnTheScreen();
    expectGrey('Reason: harassment');
    expect(screen.queryByText(/Until/u)).toBeNull();
  });

  it('closed, with no reason: no date and reason line at all', async () => {
    await renderWithI18n(<RestrictedScreen {...closed()} />);
    expect(words()).toEqual([CLOSED, TRIPS, ...ROWS, SIGN_OUT]);
    expect(screen.queryByTestId('restricted.detail')).toBeNull();
  });

  it("never shows a moderator's own words: a code the app does not know drops the reason part", async () => {
    const REMARK = 'Drove at 140 on the coast road';
    const { unmount } = await renderWithI18n(<RestrictedScreen {...suspended(REMARK)} />);
    expect(screen.getByTestId('restricted.detail')).toHaveTextContent(`Until ${UNTIL_TEXT}`);
    expect(screen.queryByText(/coast road/u)).toBeNull();
    await unmount();
    // A name every object carries is no reason code either.
    await renderWithI18n(<RestrictedScreen {...closed('constructor')} />);
    expect(screen.queryByTestId('restricted.detail')).toBeNull();
  });

  it('shows no member role in any state', async () => {
    const ROLE = /\b(?:students?|teachers?|psg|staff|admin|moderator|faculty|role)\b/iu;
    for (const props of [
      suspended('unsafe_driving'),
      suspended(),
      closed('harassment'),
      closed(),
    ]) {
      const { unmount } = await renderWithI18n(<RestrictedScreen {...props} />);
      const names = screen
        .getAllByRole('button')
        .map((control) => String(control.props.accessibilityLabel));
      for (const text of [...words(), ...names]) expect(text).not.toMatch(ROLE);
      await unmount();
    }
  });

  it.each([
    [DOWNLOAD, 'onDownloadData', 'restricted.downloadData', 'export'],
    [DELETE, 'onDeleteAccount', 'restricted.deleteAccount', 'delete'],
    [HELP, 'onHelp', 'restricted.help', 'help'],
  ] as const)(
    'the %s row: a 48 dp button with its own icon, which calls %s and nothing else',
    async (name, handler, testID, icon) => {
      const glyph = await glyphOf(icon);
      const props = suspended('unsafe_driving');
      await renderWithI18n(<RestrictedScreen {...props} />);
      const row = button(name);
      expect(row.props.testID).toBe(testID);
      expectTouchTarget(row);
      const leading = screen.getByTestId(`${testID}.icon`, { includeHiddenElements: true });
      expect(leading).toHaveTextContent(glyph);
      // The row's name is its text: the icon beside it is not read.
      expect(isHiddenFromAccessibility(leading)).toBe(true);
      await fireEvent.press(row);
      const calls = {
        onDownloadData: props.onDownloadData,
        onDeleteAccount: props.onDeleteAccount,
        onHelp: props.onHelp,
        onSignOut: props.onSignOut,
      };
      for (const [key, fn] of Object.entries(calls)) {
        expect(fn).toHaveBeenCalledTimes(key === handler ? 1 : 0);
      }
    },
  );

  it('parts the three rows with two thin lines', async () => {
    await renderWithI18n(<RestrictedScreen {...suspended()} />);
    for (const id of ['restricted.divider.1', 'restricted.divider.2']) {
      expect(screen.getByTestId(id)).toHaveStyle({
        height: 1,
        backgroundColor: sys.outlineVariant,
      });
    }
    expect(screen.queryByTestId('restricted.divider.3')).toBeNull();
  });

  it('Sign out: an outlined 48 dp button at the bottom, which calls onSignOut and nothing else', async () => {
    const props = closed('harassment');
    await renderWithI18n(<RestrictedScreen {...props} />);
    expect(screen.getAllByRole('button')).toHaveLength(4);
    const signOut = button(SIGN_OUT);
    expect(signOut.props.testID).toBe('restricted.signOut');
    expect(signOut.parent).toHaveStyle({
      backgroundColor: sys.surface,
      borderWidth: 1,
      borderColor: sys.outline,
    });
    expect(signOut).toHaveStyle({ minHeight: tokens.size.buttonMd });
    expectTouchTarget(signOut);
    // Out of the scrolling content, so it stays at the bottom of the page.
    expect(screen.getByTestId('restricted.content')).not.toContainElement(signOut);
    await fireEvent.press(signOut);
    expect(props.onSignOut).toHaveBeenCalledTimes(1);
    expect(props.onDownloadData).not.toHaveBeenCalled();
    expect(props.onDeleteAccount).not.toHaveBeenCalled();
    expect(props.onHelp).not.toHaveBeenCalled();
  });

  it('is a white page', async () => {
    await renderWithI18n(<RestrictedScreen {...suspended()} />);
    expect(screen.getByTestId('restricted.page')).toHaveStyle({
      flex: 1,
      backgroundColor: sys.surface,
    });
  });

  it('shows no hard-coded text under the pseudo-locale (05 §13.2)', async () => {
    await renderWithI18n(<RestrictedScreen {...closed('harassment')} />, { pseudo: true });
    expect(words()).toHaveLength(7);
    for (const text of words()) expect(text).toMatch(/^\[[^A-Za-z]*\]$/u);
  });
});
