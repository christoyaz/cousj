// AppBottomSheet (05 §4.9, MOB-05; 07 §5.1; S0-66, S0-93; B27): the map screens' sheet, three heights (peek, half,
// full) and the ActionBar pinned below it at every height. The handle is the button that steps the height (no
// chevron, S0-93), so the sheet is resized with a single tap and never needs a drag (WCAG 2.5.7).
import BottomSheet from '@gorhom/bottom-sheet';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { Dimensions, AccessibilityInfo, Keyboard, Platform, ScrollView, Text } from 'react-native';
import { expectTouchTarget } from '../test/touch-target';
import { renderWithI18n } from '../test/render';
import { AppBottomSheet, SheetFlatList, sheetSnapPoints } from './AppBottomSheet';
import { TopOffset } from './RibbonFrame';

interface SheetProps {
  index: number;
  snapPoints: number[];
  enableDynamicSizing: boolean;
  onChange: (index: number) => void;
  onAnimate?: (from: number, to: number) => void;
}

/** The props the sheet was last drawn with (Jest's sheet draws only its content). */
function lastSheet(render: jest.SpyInstance): SheetProps {
  const sheet = render.mock.contexts.at(-1) as { props: SheetProps };
  return sheet.props;
}

describe('sheetSnapPoints', () => {
  // Android, as drawn on the S3-MapSheet board: an 800 dp screen, a 24 dp status bar, the 104 dp bar.
  it('fits the peek to its content, puts the half at mid-screen and the full under the back button', () => {
    expect(sheetSnapPoints({ screen: 800, insetTop: 24, bar: 104, peek: 60 })).toEqual([
      212, // the 48 dp handle row + the 60 dp peek + the bar under it
      400, // the sheet's top at mid-screen
      680, // the sheet's top at 120: under the back button and the attribution
    ]);
  });

  it('keeps the three heights in order when the peek is tall (large text)', () => {
    const [peek, half, full] = sheetSnapPoints({ screen: 640, insetTop: 0, bar: 104, peek: 300 });
    expect(peek).toBe(452);
    expect(half).toBeGreaterThan(peek);
    expect(full).toBeGreaterThan(half);
    expect(full).toBeLessThanOrEqual(640);
  });

  it('stays in order when the peek alone is taller than the window', () => {
    const [peek, half, full] = sheetSnapPoints({ screen: 640, insetTop: 0, bar: 104, peek: 500 });
    expect(peek).toBeLessThan(half);
    expect(half).toBeLessThan(full);
    expect(full).toBeLessThanOrEqual(640);
  });

  // Run 53022163681 (320 x 569, text at 200 %): the trip's summary pushed all three heights to the whole page.
  it('caps a summary that would take the whole page: the map stays, the heights stay apart', () => {
    expect(
      sheetSnapPoints({ screen: 473, head: 96, insetTop: 0, bar: 185, peek: 414, cap: true }),
    ).toEqual([
      285, // mid-screen: the summary scrolls from full
      331, // halfway between the two
      377, // under the back button and the attribution
    ]);
  });

  it('caps only where asked: other sheets keep their heights (the trip day keeps its code in view)', () => {
    expect(sheetSnapPoints({ screen: 473, head: 96, insetTop: 0, bar: 185, peek: 414 })).toEqual([
      471, 472, 473,
    ]);
  });

  it('does not cap where full would leave under two targets of scroll (landscape)', () => {
    expect(sheetSnapPoints({ screen: 360, insetTop: 24, bar: 185, peek: 250, cap: true })).toEqual([
      358, 359, 360,
    ]);
  });

  it('leaves a summary that fits under full as it was', () => {
    expect(sheetSnapPoints({ screen: 640, insetTop: 24, bar: 104, peek: 250, cap: true })).toEqual([
      402, 403, 520,
    ]);
  });
});

// Test content, not app copy
const PEEK = 'Near Kaslik';
const BAR = 'Confirm this point';
const LIST = 'Use my location';
const RECENT = 'Recent';

interface Scroller {
  scrollTo: (to: { y: number; animated: boolean }) => void;
}

describe('AppBottomSheet', () => {
  const snap = jest.spyOn(BottomSheet.prototype, 'snapToIndex');
  const draw = jest.spyOn(BottomSheet.prototype, 'render');
  beforeEach(() => {
    snap.mockClear();
    draw.mockClear();
  });

  async function renderSheet(onIndexChange = jest.fn()) {
    await renderWithI18n(
      <AppBottomSheet
        peek={<Text>{PEEK}</Text>}
        bar={<Text testID="the-bar">{BAR}</Text>}
        onIndexChange={onIndexChange}
      >
        <Text>{LIST}</Text>
      </AppBottomSheet>,
    );
    return onIndexChange;
  }

  it('shows the peek, the lists and the bar', async () => {
    await renderSheet();
    expect(screen.getByText(PEEK)).toBeOnTheScreen();
    expect(screen.getByText(LIST)).toBeOnTheScreen();
    expect(screen.getByTestId('the-bar')).toBeOnTheScreen();
  });

  it('scrolls its children by default, padded so the last one clears the bar', async () => {
    await renderSheet();
    let node = screen.getByText(LIST).parent;
    while (node !== null && node.type !== 'RCTScrollView') node = node.parent;
    expect(node).not.toBeNull();
    const style = node?.props.contentContainerStyle as unknown;
    expect(JSON.stringify(style)).toContain('"paddingBottom":104'); // the bar's first guess, until it is measured
  });

  it('draws the bar outside the sheet, so no part of the sheet covers it', async () => {
    await renderSheet();
    const sheet = screen.getByTestId('app-bottom-sheet-content');
    expect(sheet).not.toContainElement(screen.getByTestId('the-bar'));
    expect(screen.getByTestId('app-bottom-sheet-bar')).toContainElement(
      screen.getByTestId('the-bar'),
    );
    // Drawn after the sheet's content (depth first), so it is above the sheet in z-order
    const order: string[] = [];
    const walk = (node: unknown): void => {
      if (node === null || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach(walk);
      const { props, children } = node as { props: { testID?: string }; children: unknown };
      if (typeof props.testID === 'string') order.push(props.testID);
      walk(children);
    };
    walk(screen.toJSON());
    expect(order.indexOf('app-bottom-sheet-content')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('app-bottom-sheet-bar')).toBeGreaterThan(
      order.indexOf('app-bottom-sheet-content'),
    );
  });

  it('steps peek → half → full → peek with the handle, a 48 dp button named for what it does', async () => {
    const onIndexChange = await renderSheet();
    const handle = () => screen.getByRole('button', { name: /^Show (more|less)$/ });
    expectTouchTarget(handle());
    expect(handle()).toHaveAccessibleName('Show more');

    await fireEvent.press(handle());
    expect(snap).toHaveBeenLastCalledWith(1);
    expect(onIndexChange).toHaveBeenLastCalledWith(1, expect.any(Number));
    expect(handle()).toHaveAccessibleName('Show more');

    await fireEvent.press(handle());
    expect(snap).toHaveBeenLastCalledWith(2);
    expect(handle()).toHaveAccessibleName('Show less');

    await fireEvent.press(handle());
    expect(snap).toHaveBeenLastCalledWith(0);
    expect(onIndexChange).toHaveBeenLastCalledWith(0, expect.any(Number));
    expect(handle()).toHaveAccessibleName('Show more');
  });

  it('leaves the ribbon out of the window it snaps to (05 §4.7)', async () => {
    await renderSheet();
    const full = lastSheet(draw).snapPoints[2] ?? 0;
    draw.mockClear();
    await renderWithI18n(
      <TopOffset.Provider value={72}>
        <AppBottomSheet peek={<Text>{PEEK}</Text>} bar={<Text>{BAR}</Text>} />
      </TopOffset.Provider>,
    );
    expect(lastSheet(draw).snapPoints[2]).toBe(full - 72);
  });

  // 05 §4.9: the half's top is at mid-screen. The ribbon takes its head off the page, not off the screen, so a
  // half measured in the page sits lower and shows less of the sheet above the bar.
  it('keeps the half’s top at mid-screen under the ribbon', async () => {
    await renderSheet();
    const half = lastSheet(draw).snapPoints[1] ?? 0;
    draw.mockClear();
    await renderWithI18n(
      <TopOffset.Provider value={72}>
        <AppBottomSheet peek={<Text>{PEEK}</Text>} bar={<Text>{BAR}</Text>} />
      </TopOffset.Provider>,
    );
    expect(lastSheet(draw).snapPoints[1]).toBe(half);
  });

  it('reports the height a drag settles on, so the screen can hide its map buttons at full', async () => {
    const onIndexChange = await renderSheet();
    const sheet = lastSheet(draw);
    expect(sheet.enableDynamicSizing).toBe(false);
    expect(sheet.snapPoints).toHaveLength(3);
    await act(() => sheet.onChange(2));
    expect(onIndexChange).toHaveBeenLastCalledWith(2, sheet.snapPoints[2]);
    expect(screen.getByRole('button', { name: 'Show less' })).toBeOnTheScreen();
  });

  it('opens at the index the screen gives (full when the map cannot load)', async () => {
    await renderWithI18n(
      <AppBottomSheet peek={null} bar={null} initialIndex={2}>
        <Text>{RECENT}</Text>
      </AppBottomSheet>,
    );
    expect(lastSheet(draw).index).toBe(2);
    expect(screen.getByRole('button', { name: 'Show less' })).toBeOnTheScreen();
  });

  // Run 52359028862, text at 200 % on 360 x 640: a tall summary (the trip card) stood outside the scroll view,
  // so what was under it, Cancel my seat among them, could not be reached.
  it('scrolls the peek with the rest, so a tall one does not shut out what is under it', async () => {
    await renderSheet();
    const scroll = within(screen.getByTestId('app-bottom-sheet-scroll'));
    expect(scroll.getByText(PEEK)).toBeOnTheScreen();
    expect(scroll.getByText(LIST)).toBeOnTheScreen();
    expect(scroll.queryByText(BAR)).toBeNull();
  });

  // Below full the library locks the scroll where it is: left scrolled, the summary stays out of sight.
  it('goes back to the top of the scroll when it leaves full', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype as unknown as Scroller, 'scrollTo');
    await renderSheet();
    const sheet = lastSheet(draw);
    await act(() => sheet.onChange(2));
    scrollTo.mockClear();
    await act(() => sheet.onChange(1));
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
    scrollTo.mockRestore();
  });

  // The cap is for large text only (from ActionBar's 1.6): at normal size every sheet keeps its heights.
  it.each([
    [1, 638],
    [2, 320],
  ])('at text size %s, a tall summary asked to cap peeks at %s', async (fontScale, expected) => {
    const before = Dimensions.get('window');
    Dimensions.set({ window: { ...before, width: 360, height: 640, fontScale } });
    await renderWithI18n(
      <AppBottomSheet capPeek peek={<Text>{PEEK}</Text>} bar={<Text>{BAR}</Text>}>
        <Text>{LIST}</Text>
      </AppBottomSheet>,
    );
    // The measure is on the view around the summary; the event reaches it from the summary's own text.
    await fireEvent(screen.getByText(PEEK), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 500 } },
    });
    expect((lastSheet(draw) as unknown as { snapPoints: number[] }).snapPoints[0]).toBe(expected);
    await act(() => Dimensions.set({ window: before }));
  });

  it('lets a screen bring its own virtualised list (05 §16), padded so its last row clears the bar', async () => {
    await renderWithI18n(
      <AppBottomSheet peek={<Text>{PEEK}</Text>} bar={<Text>{BAR}</Text>} scrolls={false}>
        <SheetFlatList
          testID="the-list"
          data={['a', 'b']}
          keyExtractor={(item: string) => item}
          renderItem={({ item }: { item: string }) => <Text testID={`row-${item}`}>{item}</Text>}
        />
      </AppBottomSheet>,
    );
    expect(screen.getByTestId('row-a')).toBeOnTheScreen();
    expect(screen.getByTestId('row-b')).toBeOnTheScreen();
    const style = screen.getByTestId('the-list').props.contentContainerStyle as unknown;
    expect(JSON.stringify(style)).toContain('"paddingBottom":104'); // the bar's first guess, until it is measured
  });
});

describe('AppBottomSheet for a screen reader (07 §5.10; a11y annotations P7)', () => {
  let announce: jest.SpyInstance;
  beforeEach(() => {
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announce.mockClear();
  });
  const draw = jest.spyOn(BottomSheet.prototype, 'render');
  const snap = jest.spyOn(BottomSheet.prototype, 'snapToIndex');
  const handle = () => screen.getByRole('button', { name: /^Show (more|less)$/ });
  const open = (name?: string) =>
    renderWithI18n(<AppBottomSheet name={name} peek={<Text>{PEEK}</Text>} bar={null} />);
  const act_ = (actionName: string) =>
    fireEvent(handle(), 'accessibilityAction', { nativeEvent: { actionName } });

  it('says nothing as it opens, then the new height after each step', async () => {
    await open();
    expect(announce).not.toHaveBeenCalled();
    await fireEvent.press(handle());
    await fireEvent.press(handle());
    await fireEvent.press(handle());
    expect(announce.mock.calls).toEqual([
      ['Details, half height'],
      ['Details, full height'],
      ['Details, small height'],
    ]);
  });

  it('names the sheet with the screen’s name for it, and says a dragged height once', async () => {
    await open('Trip details');
    await act(() => lastSheet(draw).onChange(1));
    await act(() => lastSheet(draw).onChange(1));
    expect(announce.mock.calls).toEqual([['Trip details, half height']]);
  });

  // Android would add its own expand and collapse actions for the state, which never reach the sheet.
  it('on Android gives no expanded state', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    await open();
    const state = handle().props.accessibilityState as { expanded?: boolean } | undefined;
    expect(state?.expanded).toBeUndefined();
    os.restore();
  });

  it('on iOS tells whether it is expanded', async () => {
    await open();
    expect(handle()).toBeCollapsed();
    await fireEvent.press(handle());
    expect(handle()).toBeExpanded();
  });

  // Not "expand" and "collapse": Android takes those for its own, and keeps the state they set.
  it('offers the steps as actions, only the ones that can move it', async () => {
    await open();
    const names = () =>
      (handle().props.accessibilityActions as { name: string }[]).map((action) => action.name);
    expect(names()).toEqual(['showMore']);
    await act_('showMore');
    expect(snap).toHaveBeenLastCalledWith(1);
    expect(names()).toEqual(['showMore', 'showLess']);
    await act_('showMore');
    expect(names()).toEqual(['showLess']);
    await act_('showLess');
    expect(snap).toHaveBeenLastCalledWith(1);
  });
});

describe('AppBottomSheet with a screen reader on (05 §4.9: the list is the map’s text form)', () => {
  const snap = jest.spyOn(BottomSheet.prototype, 'snapToIndex');
  const draw = jest.spyOn(BottomSheet.prototype, 'render');
  afterEach(() => jest.restoreAllMocks());

  it('opens at full, without announcing it as a change', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announce.mockClear();
    snap.mockClear();
    draw.mockClear(); // the spy is shared with the sheets drawn before
    const onIndexChange = jest.fn();
    await renderWithI18n(
      <AppBottomSheet peek={<Text>{PEEK}</Text>} bar={null} onIndexChange={onIndexChange} />,
    );
    // The index the sheet is given, not one snap: the library drops a snap made before its layout.
    expect(lastSheet(draw).index).toBe(2);
    // A new sheet, full from its first draw: the library also drops an index changed before it has mounted.
    const full = draw.mock.contexts.at(-1) as object;
    const drawnByIt = draw.mock.contexts.filter((context) => context === full);
    expect(drawnByIt).toHaveLength(draw.mock.contexts.length - draw.mock.contexts.indexOf(full));
    expect(draw.mock.contexts.indexOf(full)).toBeGreaterThan(0);
    expect(onIndexChange).toHaveBeenLastCalledWith(2, expect.any(Number));
    expect(screen.getByRole('button', { name: 'Show less' })).toBeOnTheScreen();
    expect(announce).not.toHaveBeenCalled();
  });

  it('stays put when the question itself fails', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockRejectedValue(new Error('no'));
    await renderWithI18n(<AppBottomSheet peek={<Text>{PEEK}</Text>} bar={null} />);
    expect(screen.getByRole('button', { name: 'Show more' })).toBeOnTheScreen();
  });

  it('stays at the screen’s height without one', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
    snap.mockClear();
    await renderWithI18n(<AppBottomSheet peek={<Text>{PEEK}</Text>} bar={null} />);
    expect(snap).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Show more' })).toBeOnTheScreen();
  });
});

describe('AppBottomSheet and the keyboard', () => {
  const os = Platform.OS;
  // Made before each test: an earlier block restores every mock.
  let snap: jest.SpyInstance;
  let draw: jest.SpyInstance;
  const heard = new Map<string, () => void>();
  beforeEach(() => {
    heard.clear();
    snap = jest.spyOn(BottomSheet.prototype, 'snapToIndex');
    draw = jest.spyOn(BottomSheet.prototype, 'render');
    snap.mockClear();
    draw.mockClear();
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, run: () => void) => {
      heard.set(name, run);
      return { remove: () => heard.delete(name) };
    }) as never);
  });
  afterEach(() => {
    Platform.OS = os;
  });

  const open = async (platform: 'ios' | 'android') => {
    Platform.OS = platform;
    await renderWithI18n(<AppBottomSheet peek={<Text>{PEEK}</Text>} bar={<Text>{BAR}</Text>} />);
  };
  const change = (next: number) => act(() => lastSheet(draw).onChange(next));
  const keyboard = (name: string) => act(() => heard.get(name)?.());

  it('goes back to the height it had before the keyboard', async () => {
    await open('ios');
    await change(0);
    await keyboard('keyboardWillShow');
    await change(2); // the library raising the sheet above the keyboard
    await keyboard('keyboardWillHide');
    expect(snap).toHaveBeenCalledTimes(1);
    expect(snap).toHaveBeenCalledWith(0);
  });

  // The library's order for a swipe down with the keyboard up: it closes the keyboard, then says where it
  // animates to (onAnimate), and reports the new height (onChange) only once the animation ends.
  it.each([
    [1, 0],
    [0, 1],
  ])('from %d, a swipe to %d with the keyboard up stays there', async (before, to) => {
    await open('ios');
    await change(before);
    await keyboard('keyboardWillShow');
    await change(2);
    await act(() => lastSheet(draw).onAnimate?.(2, to));
    await keyboard('keyboardWillHide');
    expect(snap.mock.calls).toEqual([[to]]);
  });

  it('does not take the library’s own raise for a drag', async () => {
    await open('ios');
    await change(0);
    await keyboard('keyboardWillShow');
    await act(() => lastSheet(draw).onAnimate?.(0, 2));
    await keyboard('keyboardWillHide');
    expect(snap.mock.calls).toEqual([[0]]);
  });

  // Android has no "will" events, and its edge-to-edge window does not resize either.
  it('goes back on Android too, on the "did" events', async () => {
    await open('android');
    await change(0);
    await keyboard('keyboardDidShow');
    await change(2);
    await keyboard('keyboardDidHide');
    expect(snap.mock.calls).toEqual([[0]]);
  });
});
