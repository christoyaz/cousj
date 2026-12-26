// M35, the person card (05 M35; 07 §12.2; S0-34..S0-38, S0-58): the full name, "✓ Verified" and its one line
// only when earned, "Signed in with a USJ account" as plain text for every member, the faculty only when the
// member added it, this trip's weekly days for a series, Report and Block. Fictitious personas (02 §12.1).
import { fireEvent, screen, within } from '@testing-library/react-native';
import { Text } from 'react-native';
import { glyphOf } from '../../../test/glyph';
import { renderWithI18n, spokenTexts } from '../../../test/render';
import { cousjTheme } from '../../../theme/theme';
import { expectTouchTarget } from '../../../test/touch-target';
import { PersonCardScreen, type PersonCardScreenProps } from '../index';

// The feature's index also exports ProfileTab, whose shell reads the boot gate (its cache is AsyncStorage) and
// registers push at each boot (B25): AsyncStorage's mock and a registrar that does nothing (test/push-stub.ts).
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock(
  '../../../lib/push-native',
  () => jest.requireActual<{ pushNativeStub: object }>('../../../test/push-stub').pushNativeStub,
);

const KARIM: PersonCardScreenProps = {
  fullName: 'Karim Haddad',
  verified: true,
  faculty: 'ESIB · Faculty of Engineering',
  weeklyDays: 'Monday',
  onReport: jest.fn(),
  onBlock: jest.fn(),
};
// The new member of the fixtures: no completed trip, so no mark (02 §12.1, U-REQ).
const JAD: PersonCardScreenProps = { ...KARIM, fullName: 'Jad Tannous', verified: false };

describe('PersonCardScreen (M35)', () => {
  it('names the member in full as the sheet header', async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} />);
    expect(screen.getByRole('header', { name: 'Karim Haddad' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Karim Haddad' })).toHaveProp(
      'testID',
      'sheet-title',
    );
  });

  it('verified: "Verified" and "Has completed a trip on CoUSJ"', async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} />);
    expect(screen.getByText('Verified')).toBeOnTheScreen();
    expect(screen.getByText('Has completed a trip on CoUSJ')).toBeOnTheScreen();
  });

  it('the mark and its line are one focus stop: "Verified. Has completed a trip on CoUSJ"', async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} />);
    const mark = screen.getByLabelText('Verified. Has completed a trip on CoUSJ');
    expect(mark.props.accessible).toBe(true);
    expect(within(mark).getByText('Verified')).toBeOnTheScreen();
    expect(within(mark).getByText('Has completed a trip on CoUSJ')).toBeOnTheScreen();
  });

  it('not verified: nothing in the mark\'s place, no "New" tag, no role or e-mail', async () => {
    await renderWithI18n(<PersonCardScreen {...JAD} />);
    expect(spokenTexts()).toEqual([
      'Jad Tannous',
      'Signed in with a USJ account',
      'ESIB · Faculty of Engineering',
      'Drives this trip every Monday',
      'Report',
      'Block',
    ]);
  });

  it.each([
    ['verified', KARIM],
    ['not verified', JAD],
  ])('"Signed in with a USJ account" is plain text, never a button (%s)', async (_, person) => {
    await renderWithI18n(<PersonCardScreen {...person} />);
    expect(screen.getByText('Signed in with a USJ account')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /USJ account/u })).toBeNull();
  });

  it('shows the faculty only when the member added it', async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} faculty={null} />);
    expect(screen.queryByText('ESIB · Faculty of Engineering')).toBeNull();
    expect(screen.getByText('Signed in with a USJ account')).toBeOnTheScreen();
  });

  it("shows this trip's weekly day for a series and nothing for a one-off trip", async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} />);
    expect(screen.getByText('Drives this trip every Monday')).toBeOnTheScreen();
    await screen.unmount();
    await renderWithI18n(<PersonCardScreen {...KARIM} weeklyDays={null} />);
    expect(screen.queryByText(/Drives this trip/u)).toBeNull();
  });

  it('Report and Block are 48 dp buttons that call their own action', async () => {
    const onReport = jest.fn();
    const onBlock = jest.fn();
    await renderWithI18n(<PersonCardScreen {...KARIM} onReport={onReport} onBlock={onBlock} />);
    const report = screen.getByRole('button', { name: 'Report' });
    const block = screen.getByRole('button', { name: 'Block' });
    expectTouchTarget(report);
    expectTouchTarget(block);
    await fireEvent.press(report);
    expect(onReport).toHaveBeenCalledTimes(1);
    expect(onBlock).not.toHaveBeenCalled();
    await fireEvent.press(block);
    expect(onBlock).toHaveBeenCalledTimes(1);
  });

  // B31 (Tue 15 Dec 2026): the card opens from a trip before Report exists (B39); with neither action given, no
  // button is drawn that does nothing.
  it('draws no Report and no Block when neither action is given', async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} onReport={undefined} onBlock={undefined} />);
    expect(screen.queryByRole('button', { name: 'Report' })).toBeNull();
    expect(screen.queryByTestId('person-actions')).toBeNull();
    expect(screen.getByText('Signed in with a USJ account')).toBeOnTheScreen();
  });

  // The S1-People board (S0-39, redrawn S0-60): two equal tonal pills side by side, each with its icon.
  it('Report and Block are two equal tonal buttons side by side, each with its icon', async () => {
    const [flag, cancel] = [await glyphOf('report'), await glyphOf('block')];
    await renderWithI18n(<PersonCardScreen {...KARIM} />);
    const row = screen.getByTestId('person-actions');
    expect(row).toHaveStyle({ flexDirection: 'row' });
    const hidden = { includeHiddenElements: true };
    for (const [name, icon] of [
      ['Report', flag],
      ['Block', cancel],
    ] as const) {
      const button = within(row).getByRole('button', { name });
      expect(button.parent).toHaveStyle({ backgroundColor: cousjTheme.colors.secondaryContainer });
      expect(within(button).getByText(icon, hidden)).toBeTruthy();
    }
    for (const id of ['person-report-box', 'person-block-box']) {
      expect(screen.getByTestId(id).parent).toHaveStyle({ flex: 1 });
    }
  });

  it("a prospect's card (no onBlock) keeps Report and has no Block", async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} onBlock={undefined} />);
    expect(screen.getByRole('button', { name: 'Report' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Block' })).toBeNull();
  });

  it('reads in the annotated order (a11y annotations, M35)', async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} />);
    expect(spokenTexts()).toEqual([
      'Karim Haddad',
      'Verified',
      'Has completed a trip on CoUSJ',
      'Signed in with a USJ account',
      'ESIB · Faculty of Engineering',
      'Drives this trip every Monday',
      'Report',
      'Block',
    ]);
  });

  it('shows no hard-coded text under the pseudo-locale (05 §13.2)', async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} />, { pseudo: true });
    const data = new Set(['Karim Haddad', 'ESIB · Faculty of Engineering']);
    const texts = spokenTexts();
    expect(texts.length).toBeGreaterThanOrEqual(8);
    for (const text of texts) {
      // The weekday is data inside the sentence; the sentence around it must be pseudo text.
      expect(data.has(text) || /^\[[^A-Za-z]*\]$/u.test(text.replace('Monday', ''))).toBe(true);
    }
  });
});

it('has a visible Close, so no drag is needed to leave (05 M35; a11y P9, G8)', async () => {
  const onClose = jest.fn();
  await renderWithI18n(<PersonCardScreen {...KARIM} onClose={onClose} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('draws no Close as a screen of its own, which has Back', async () => {
  await renderWithI18n(<PersonCardScreen {...KARIM} />);
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
});

// B76 (X4; 07 §12.2 RatingSummary and ReliabilityCounts).
describe('PersonCardScreen: ratings and reliability', () => {
  const reliability = { lateCancellations: 1, noShows: 0, lateArrivals: 2 };

  it('shows the average with its count as one focus stop', async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} rating={{ average: 4.67, count: 6 }} />);
    const line = screen.getByLabelText('Average 4.7 out of 5, 6 ratings');
    expect(line.props.accessible).toBe(true);
    expect(within(line).getByText('4.7 (6)')).toBeOnTheScreen();
  });

  it('says each count in words, zeros included', async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} reliability={reliability} />);
    expect(screen.getByText('1 late cancellation')).toBeOnTheScreen();
    expect(screen.getByText('0 no-shows')).toBeOnTheScreen();
    expect(screen.getByText('2 late arrivals')).toBeOnTheScreen();
  });

  it('draws the counts muted, never red (07 §12.2)', async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} reliability={reliability} />);
    for (const text of ['1 late cancellation', '0 no-shows', '2 late arrivals']) {
      expect(screen.getByText(text)).toHaveStyle({
        color: cousjTheme.colors.onSurfaceVariant,
      });
    }
  });

  it('shows neither line without them: no "New", no zero average', async () => {
    await renderWithI18n(<PersonCardScreen {...KARIM} rating={null} />);
    expect(screen.queryByText(/\(\d+\)|no-shows|late arrivals|New/u)).toBeNull();
    expect(screen.queryByLabelText(/Average/u)).toBeNull();
  });
});

const CAR = 'Grey Zephyrine Moulin';

it("shows the car it is given among a driver's lines (05 M35, X1)", async () => {
  await renderWithI18n(<PersonCardScreen {...KARIM} car={<Text testID="car">{CAR}</Text>} />);
  expect(screen.getByTestId('car')).toBeOnTheScreen();
});
