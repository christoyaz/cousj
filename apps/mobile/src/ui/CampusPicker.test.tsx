// CampusPicker (07 §5.2; 05 M22's campus step, S0-90): a local search over the campus rows it is given, a
// "Recent" group of at most three, "All campuses" by `sort`, the whole list one radio group, and the "No
// campus matches" line. The rows are fictitious, so nothing here can come from a hard-coded campus.
import { tokens } from '@cousj/design-tokens';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import {
  Keyboard,
  Platform,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
  AccessibilityInfo,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import safeArea from 'react-native-safe-area-context/jest/mock';
import { useState } from 'react';
import { renderWithI18n, visibleTexts } from '../test/render';
import { expectTouchTarget, touchTarget } from '../test/touch-target';
import { textStyle } from './AppText';
import { CampusPicker, type CampusOption } from './CampusPicker';

const campus = (
  sort: number,
  code: string,
  short_name: string,
  name: string,
  address: string,
  aliases: string[] = [],
): CampusOption => ({ id: `id-${code}`, code, short_name, name, aliases, address, sort });

// Given out of `sort` order, as a query might return them.
const ROWS: CampusOption[] = [
  campus(3, 'CXC', 'CXC Cedar Ridge', 'Forestry Campus', 'Cedar Ridge, Upper Road'),
  campus(1, 'CXA', 'CXA North Hill', 'Health Sciences Campus', 'North Hill, Rue des Pins'),
  campus(4, 'CXD', 'CXD Old Port', 'Maritime Campus', 'Old Port, Quay 4', ['Harbour']),
  campus(2, 'CXB', 'CXB Vallée', 'Campus des Lettres Élysée', 'Vallée, Rue du Pont', ['CSX']),
];
const NAMES = {
  CXA: 'CXA North Hill, North Hill, Rue des Pins',
  CXB: 'CXB Vallée, Vallée, Rue du Pont',
  CXC: 'CXC Cedar Ridge, Cedar Ridge, Upper Road',
  CXD: 'CXD Old Port, Old Port, Quay 4',
};

function Picker({ recentIds, start = null }: { recentIds?: string[]; start?: string | null }) {
  const [selectedId, setSelectedId] = useState(start);
  return (
    <CampusPicker
      campuses={ROWS}
      recentIds={recentIds}
      selectedId={selectedId}
      onSelect={setSelectedId}
    />
  );
}

const radios = () =>
  screen.queryAllByRole('radio').map((row) => row.props['accessibilityLabel'] as string);
const search = () => screen.getByRole('search', { name: 'Search a campus' });

describe('CampusPicker: the list (07 §5.2, 05 M22)', () => {
  it.each([
    ['android', 12],
    ['ios', 8],
  ] as const)('on %s starts the search field %i dp under the top bar (find-6)', async (os, gap) => {
    jest.replaceProperty(Platform, 'OS', os);
    await renderWithI18n(<CampusPicker campuses={ROWS} onSelect={jest.fn()} testID="p" />);
    expect(screen.getByTestId('p-search-box')).toHaveStyle({ paddingTop: gap });
    jest.restoreAllMocks();
  });

  it('lists every campus it is given under "All campuses", ordered by sort', async () => {
    await renderWithI18n(<Picker />);
    expect(screen.getByRole('header', { name: 'All campuses' })).toBeOnTheScreen();
    expect(radios()).toEqual([NAMES.CXA, NAMES.CXB, NAMES.CXC, NAMES.CXD]);
  });

  it('writes the short name in the body role (§5.2; the S6-WhereTo board)', async () => {
    await renderWithI18n(<Picker />);
    const { fontSize, fontWeight } = textStyle('body', 'ios');
    expect(screen.getByText('CXA North Hill', { includeHiddenElements: true })).toHaveStyle({
      fontSize,
      fontWeight,
    });
  });

  it('leads a recent row with the history mark and every campus with the campus mark (M22)', async () => {
    await renderWithI18n(<Picker recentIds={['id-CXB']} />);
    const marks = (kind: string) =>
      screen.queryAllByTestId(`campus-picker-mark-${kind}`, { includeHiddenElements: true });
    expect(marks('history')).toHaveLength(1);
    expect(marks('campus')).toHaveLength(4);
  });

  it('shows the short name over the address line on each row', async () => {
    await renderWithI18n(<Picker />);
    const texts = visibleTexts();
    expect(texts.indexOf('North Hill, Rue des Pins')).toBe(texts.indexOf('CXA North Hill') + 1);
  });

  it('has no "Recent" group when the member has no recent campus', async () => {
    await renderWithI18n(<Picker />);
    expect(screen.queryByRole('header', { name: 'Recent' })).toBeNull();
    expect(radios()).toHaveLength(4);
  });

  it('puts at most three recent campuses first, most recent first, each named "…, recent"', async () => {
    await renderWithI18n(<Picker recentIds={['id-CXD', 'id-CXB', 'id-CXA', 'id-CXC']} />);
    expect(screen.getByRole('header', { name: 'Recent' })).toBeOnTheScreen();
    expect(radios()).toEqual([
      `${NAMES.CXD}, recent`,
      `${NAMES.CXB}, recent`,
      `${NAMES.CXA}, recent`,
      NAMES.CXA,
      NAMES.CXB,
      NAMES.CXC,
      NAMES.CXD,
    ]);
  });

  it('does not show a recent campus that is no longer among the rows (closed since)', async () => {
    await renderWithI18n(<Picker recentIds={['id-GONE', 'id-CXC']} />);
    expect(radios().slice(0, 2)).toEqual([`${NAMES.CXC}, recent`, NAMES.CXA]);
  });

  it('has no "Recent" group when every recent campus has closed', async () => {
    await renderWithI18n(<Picker recentIds={['id-GONE']} />);
    expect(screen.queryByRole('header', { name: 'Recent' })).toBeNull();
    expect(radios()).toHaveLength(4);
  });

  it('shows the search field alone when it is given no campus: no line, no heading, no row', async () => {
    await renderWithI18n(<CampusPicker campuses={[]} onSelect={jest.fn()} />);
    expect(search()).toBeOnTheScreen();
    expect(screen.queryByText(/No campus matches/u)).toBeNull();
    expect(screen.queryAllByRole('header')).toHaveLength(0);
    expect(radios()).toHaveLength(0);
    expect(screen.queryByTestId('campus-picker-list')).toBeNull();
  });

  it('says the line for a search over no campus at all', async () => {
    await renderWithI18n(<CampusPicker campuses={[]} onSelect={jest.fn()} />);
    await fireEvent.changeText(search(), 'xyz');
    expect(screen.getByText("No campus matches 'xyz'.")).toBeOnTheScreen();
  });
});

describe('CampusPicker: one radio group (05 M22 A11y)', () => {
  it('holds both sections in one radio group', async () => {
    await renderWithI18n(<Picker recentIds={['id-CXB']} />);
    const group = screen.getByTestId('campus-picker-list');
    expect(group).toHaveProp('accessibilityRole', 'radiogroup');
    expect(within(group).getAllByRole('radio')).toHaveLength(5);
    expect(within(group).getAllByRole('header')).toHaveLength(2);
  });

  it('checks only the chosen campus, in both sections', async () => {
    await renderWithI18n(<Picker recentIds={['id-CXB']} start="id-CXB" />);
    expect(screen.getByRole('radio', { name: `${NAMES.CXB}, recent` })).toBeChecked();
    expect(screen.getByRole('radio', { name: NAMES.CXB })).toBeChecked();
    expect(screen.getByRole('radio', { name: NAMES.CXA })).not.toBeChecked();
  });

  it('gives the pressed campus id to onSelect', async () => {
    const onSelect = jest.fn();
    await renderWithI18n(<CampusPicker campuses={ROWS} onSelect={onSelect} />);
    await fireEvent.press(screen.getByRole('radio', { name: NAMES.CXC }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('id-CXC');
  });

  it('makes each row at least 56 dp high (layout.listRowOneLine), so its target passes 48', async () => {
    await renderWithI18n(<Picker recentIds={['id-CXB']} />);
    for (const row of screen.getAllByRole('radio')) {
      expectTouchTarget(row);
      expect(touchTarget(row).height).toBeGreaterThanOrEqual(tokens.layout.listRowOneLine);
    }
  });

  it('is a 56 dp row at the default size: the two lines centred, no vertical padding (S0-90)', async () => {
    await renderWithI18n(<Picker />);
    const row = screen.getByRole('radio', { name: NAMES.CXA });
    expect(row).toHaveStyle({
      minHeight: tokens.layout.listRowOneLine,
      justifyContent: 'center',
    });
    for (const node of [row, ...row.queryAll(() => true)]) {
      const style: ViewStyle =
        StyleSheet.flatten(node.props['style'] as ViewStyle | undefined) ?? {};
      expect([style.padding, style.paddingVertical, style.paddingTop, style.paddingBottom]).toEqual(
        [undefined, undefined, undefined, undefined],
      );
    }
  });

  it('names each row for Maestro as 05 §4.8 does: <testID>.<code>, the recent copy apart', async () => {
    await renderWithI18n(
      <CampusPicker
        campuses={ROWS}
        recentIds={['id-CXB']}
        onSelect={jest.fn()}
        testID="find.campus"
      />,
    );
    expect(screen.getByTestId('find.campus.CXB')).toHaveProp('accessibilityLabel', NAMES.CXB);
    expect(screen.getByTestId('find.campus.recent.CXB')).toHaveProp(
      'accessibilityLabel',
      `${NAMES.CXB}, recent`,
    );
    const ids = screen.getAllByRole('radio').map((row) => row.props['testID'] as string);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('lets the OS text size grow the row texts, the short name on two lines at most (07 §3.3)', async () => {
    await renderWithI18n(<Picker />);
    expect(screen.getByText('CXA North Hill', { includeHiddenElements: true })).toHaveProp(
      'numberOfLines',
      2,
    );
    expect(
      screen.getByText('North Hill, Rue des Pins', { includeHiddenElements: true }).props
        .numberOfLines,
    ).toBeUndefined();
  });
});

describe('CampusPicker: the local search (07 §5.2)', () => {
  const find = async (query: string) => {
    await renderWithI18n(<Picker recentIds={['id-CXB', 'id-CXD']} />);
    await fireEvent.changeText(search(), query);
    return radios();
  };

  it('is a search field named "Search a campus", at least 48 dp high, with nothing to press while empty', async () => {
    await renderWithI18n(<Picker />);
    expect(search()).toHaveProp('placeholder', 'Search a campus');
    expectTouchTarget(search());
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  // The device run of B30 (320 dp, font 2.0): Android wrapped the field's own placeholder to "Search a /
  // campus" and the 56 dp field cut the second line. The placeholder is drawn on one line instead, ended by
  // "…" when it does not fit, and the field keeps the whole label as its name.
  const drawnPlaceholder = () =>
    screen.queryByTestId('campus-picker-search-placeholder', { includeHiddenElements: true });

  it('draws its placeholder on one line, ended by "…", the whole label kept as the name (320 dp, 200 %)', async () => {
    await renderWithI18n(<Picker />);
    const drawn = drawnPlaceholder();
    expect(drawn).toHaveTextContent('Search a campus');
    expect(drawn).toHaveProp('numberOfLines', 1);
    expect(drawn).toHaveProp('ellipsizeMode', 'tail');
    expect(drawn).toHaveProp('maxFontSizeMultiplier', 0);
    // Read once, as the field's name, not a second time as a text.
    expect(drawn).toHaveProp('importantForAccessibility', 'no-hide-descendants');
    expect(drawn).toHaveProp('accessibilityElementsHidden', true);
    // The phone's own placeholder, which wraps, is not drawn.
    expect(search()).toHaveProp('placeholderTextColor', 'transparent');
    expect(search()).toHaveProp('accessibilityLabel', 'Search a campus');
  });

  // Issue 1418 (find-2): Paper insets an input with a leading icon by a margin, not a padding, so the drawn
  // placeholder sat on the magnifier.
  it('starts its drawn placeholder after the magnifier, where the typed text starts', async () => {
    await renderWithI18n(<Picker />);
    const margin = (node: { props: { style?: unknown } } | null | undefined) =>
      StyleSheet.flatten(node?.props.style as StyleProp<ViewStyle>)?.marginLeft;
    const input = margin(search());
    expect(input).toBeGreaterThan(0);
    expect(margin(drawnPlaceholder()?.parent)).toBe(input);
  });

  it('hides the drawn placeholder while the search holds text, and shows it again when emptied', async () => {
    await renderWithI18n(<Picker />);
    await fireEvent.changeText(search(), 'Old');
    expect(drawnPlaceholder()).toBeNull();
    await fireEvent.changeText(search(), '');
    expect(drawnPlaceholder()).not.toBeNull();
  });

  it('matches the code', async () => {
    expect(await find('CXC')).toEqual([NAMES.CXC]);
  });

  it('matches the short name', async () => {
    expect(await find('Old Port')).toEqual([NAMES.CXD]);
  });

  it('matches the full name', async () => {
    expect(await find('Forestry')).toEqual([NAMES.CXC]);
  });

  it('matches an alias', async () => {
    expect(await find('CSX')).toEqual([NAMES.CXB]);
    await fireEvent.changeText(search(), 'Harbour');
    expect(radios()).toEqual([NAMES.CXD]);
  });

  it('ignores case, accents and the spaces around the words', async () => {
    expect(await find('  vallee ')).toEqual([NAMES.CXB]);
    await fireEvent.changeText(search(), 'ELYSEE');
    expect(radios()).toEqual([NAMES.CXB]);
  });

  it('shows the matches once, by sort, with no "Recent" group while searching', async () => {
    expect(await find('campus')).toEqual([NAMES.CXA, NAMES.CXB, NAMES.CXC, NAMES.CXD]);
    expect(screen.queryByRole('header', { name: 'Recent' })).toBeNull();
    expect(screen.getByRole('header', { name: 'All campuses' })).toBeOnTheScreen();
  });

  it('does not search the address', async () => {
    expect(await find('Quay')).toEqual([]);
  });

  it('says "No campus matches \'xyz\'." when nothing matches, with no row and no heading', async () => {
    await renderWithI18n(<Picker recentIds={['id-CXB']} />);
    await fireEvent.changeText(search(), 'xyz');
    expect(screen.getByText("No campus matches 'xyz'.")).toBeOnTheScreen();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryAllByRole('header')).toHaveLength(0);
  });

  it('brings the whole list back, "Recent" first, when the search is emptied', async () => {
    await renderWithI18n(<Picker recentIds={['id-CXB']} />);
    await fireEvent.changeText(search(), 'xyz');
    await fireEvent.changeText(search(), '');
    expect(screen.queryByText(/No campus matches/u)).toBeNull();
    expect(radios()).toHaveLength(5);
    expect(radios()[0]).toBe(`${NAMES.CXB}, recent`);
  });
});

describe('CampusPicker: Clear search, the full list one tap away (05 M22 States)', () => {
  const clear = () => screen.queryByRole('button', { name: 'Clear search' });

  it('shows the button only while the search holds text', async () => {
    await renderWithI18n(<Picker />);
    expect(clear()).toBeNull();
    await fireEvent.changeText(search(), 'Old');
    expect(clear()).toBeOnTheScreen();
    await fireEvent.changeText(search(), '');
    expect(clear()).toBeNull();
  });

  it('is the one button, at least 48 dp each way', async () => {
    await renderWithI18n(<Picker />);
    await fireEvent.changeText(search(), 'Old');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    const button = screen.getByRole('button', { name: 'Clear search' });
    expectTouchTarget(button);
    // Its own box, not Paper's 40 dp and hit slop (Jest runs as iOS).
    expect(button).toHaveStyle({ width: tokens.size.touchMin, height: tokens.size.touchMin });
  });

  it('empties the field when pressed, and the whole list returns, "Recent" first', async () => {
    await renderWithI18n(<Picker recentIds={['id-CXB']} />);
    await fireEvent.changeText(search(), 'Old Port');
    expect(radios()).toEqual([NAMES.CXD]);
    await fireEvent.press(screen.getByRole('button', { name: 'Clear search' }));
    expect(search()).toHaveProp('value', '');
    expect(radios()).toEqual([`${NAMES.CXB}, recent`, NAMES.CXA, NAMES.CXB, NAMES.CXC, NAMES.CXD]);
    expect(clear()).toBeNull();
  });

  it('is the one tap back from "No campus matches"', async () => {
    await renderWithI18n(<Picker />);
    await fireEvent.changeText(search(), 'xyz');
    expect(screen.getByText("No campus matches 'xyz'.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.queryByText(/No campus matches/u)).toBeNull();
    expect(radios()).toEqual([NAMES.CXA, NAMES.CXB, NAMES.CXC, NAMES.CXD]);
  });
});

const NAV_BAR = {
  frame: { x: 0, y: 0, width: 360, height: 800 },
  insets: { ...safeArea.initialWindowMetrics.insets, bottom: 48 },
};

describe('CampusPicker with the keyboard up (edge-to-edge: the window does not resize)', () => {
  // Android reports the keyboard without the navigation bar under it (React Native's ReactRootView takes the
  // bar's inset off), so the bar is added back; iOS reports the whole height.
  it.each([
    ['android', 348],
    ['ios', 300],
  ] as const)(
    'on %s leaves %d under the list, so the last campus clears the keyboard',
    async (os, room) => {
      const before = Platform.OS;
      Platform.OS = os;
      const heard = new Map<string, (event?: unknown) => void>();
      const spy = jest.spyOn(Keyboard, 'addListener').mockImplementation(((
        name: string,
        run: () => void,
      ) => {
        heard.set(name, run);
        return { remove: () => heard.delete(name) };
      }) as never);
      await renderWithI18n(
        <SafeAreaProvider initialMetrics={NAV_BAR}>
          <Picker />
        </SafeAreaProvider>,
      );
      const root = () =>
        StyleSheet.flatten(screen.getByTestId('campus-picker').props.style as ViewStyle);
      await act(() => heard.get('keyboardDidShow')?.({ endCoordinates: { height: 300 } }));
      expect(root()).toMatchObject({ paddingBottom: room });
      await act(() => heard.get('keyboardDidHide')?.());
      expect(root()?.paddingBottom ?? 0).toBe(0);
      spy.mockRestore();
      Platform.OS = before;
    },
  );
});

describe('CampusPicker, said on iPhone (07 §9.2)', () => {
  const said = () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    return jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => undefined);
  };
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.restoreAllMocks());

  it('says that no campus matches once, when the typing pauses', async () => {
    const announce = said();
    jest.useFakeTimers();
    await renderWithI18n(<Picker />);
    for (const query of ['x', 'xy', 'xyz']) await fireEvent.changeText(search(), query);
    expect(announce).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(1000));
    expect(announce.mock.calls).toEqual([["No campus matches 'xyz'.", { queue: true }]]);
    jest.useRealTimers();
  });
});
