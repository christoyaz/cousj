// AppBottomSheet (05 §4.9, MOB-05; 07 §5.1; S0-66, S0-93; B27): the sheet of the map screens (M17, M23, M26,
// M28, M36), at three heights, over the map. Peek fits its content (the handle row, then the screen's summary);
// half puts the sheet's top at mid-screen; full puts it under the back button and the attribution. The sheet
// and the screen's ActionBar are one white slab: the bar is pinned at the bottom outside the sheet and above
// it in z-order, so the sheet's content scrolls under it and no part of the sheet ever covers it; its 1 dp
// line is the bar's own top edge. The handle is the button (S0-93: no chevron): a 48 dp row around the grabber
// that steps peek → half → full → peek, named "Show more", or "Show less" at full. Dragging still works.
// `enableDynamicSizing` is off so the snap points stay three (the open point of B27's S0-66 bullet). Top
// corners: 28 dp (`radius.xl`); the iPhone's 34 pt has no token yet (open).
import BottomSheet, {
  BottomSheetFlatList,
  BottomSheetScrollView,
  type BottomSheetBackgroundProps,
  type BottomSheetScrollViewMethods,
} from '@gorhom/bottom-sheet';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  type FlatListProps,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useScreenReader } from '../lib/useScreenReader';
import { UP_SHADOW } from './up-shadow';
import { useAppTheme } from '../theme/theme';
import { useTopOffset } from './RibbonFrame';
import { STACK_AT } from './TripCard';
import { hiddenFromAccessibility } from './state';

export type SheetIndex = 0 | 1 | 2;

/** The bar's height, for a list the screen brings (`scrolls={false}`): its last row clears the bar. */
const BarHeight = createContext(0);

/**
 * A virtualised list for a long sheet (05 §16: lists are FlatLists): the library's own, padded under the pinned bar.
 * Used as the only child of an `AppBottomSheet` with `scrolls={false}`.
 */
export function SheetFlatList<T>({ contentContainerStyle, ...props }: FlatListProps<T>) {
  const bar = useContext(BarHeight);
  return (
    <BottomSheetFlatList
      {...props}
      contentContainerStyle={[contentContainerStyle, { paddingBottom: bar }]}
    />
  );
}

/** The handle row's height: Material 3's drag handle centred in a 48 dp row (S0-66). */
const HANDLE_ROW = 48;
const GRABBER_WIDTH = 32;
const GRABBER_HEIGHT = 4;
/** Before the bar and the peek are measured: the 104 dp Android bar, one line of peek. */
const FIRST_BAR = 104;
const FIRST_PEEK = 56;

export interface SnapInput {
  /** The window's height, less the ribbon's head. */
  screen: number;
  /** The ribbon's head, which the half still counts: its top is at the screen's middle, not the page's. */
  head?: number;
  /** The status bar's height (the safe area's top inset). */
  insetTop: number;
  /** The ActionBar's height, its bottom inset included. */
  bar: number;
  /** The peek content's height, under the handle row. */
  peek: number;
  /** Caps a summary that full cannot hold; only for one that scrolls. */
  cap?: boolean;
}

/**
 * The sheet's three heights, from the bottom of the screen (the bar is under the sheet's lower part): the
 * fitted peek; the half, its top at mid-screen; the full, its top under the 48 dp back button and the
 * attribution line (the status bar + 8 + 48 + 8 + 24 + 8 = 96: 120 of 800 on Android, as drawn). They stay in
 * order when the peek is tall (large text). With `cap`, a summary too tall even for the full height is capped:
 * the peek goes to mid-screen (never less than one target of summary over the bar), the half halfway to full, and
 * the rest of the summary scrolls at full, where two targets of room must be left for that.
 */
export function sheetSnapPoints({
  screen,
  insetTop,
  bar,
  peek,
  head = 0,
  cap = false,
}: SnapInput): [number, number, number] {
  const peekHeight = Math.round(HANDLE_ROW + peek + bar);
  const under = Math.round(screen - insetTop - 96);
  const mid = Math.round((screen + head) / 2);
  const capped = Math.max(mid, Math.round(HANDLE_ROW + bar) + HANDLE_ROW);
  const room = under - HANDLE_ROW - bar;
  if (cap && peekHeight > under - 2 && capped < under - 2 && room >= HANDLE_ROW * 2) {
    return [capped, Math.round((capped + under) / 2), under];
  }
  const full = Math.min(Math.max(Math.round(screen - insetTop - 96), peekHeight + 2), screen);
  const small = Math.min(peekHeight, full - 2);
  const half = Math.min(Math.max(Math.round((screen + head) / 2), small + 1), full - 1);
  return [small, half, full];
}

/** The sheet's surface, drawn only: the library's own is an accessible "Bottom Sheet" in English. */
function Background({ pointerEvents, style }: BottomSheetBackgroundProps) {
  return <View pointerEvents={pointerEvents} style={style} {...hiddenFromAccessibility} />;
}

export interface AppBottomSheetProps {
  /** What the sheet holds, already translated, said with each new height ("Trip details"). */
  name?: string;
  /** The peek's content, fitted: the screen's one-line summary (M17: the place and the drive time). */
  peek: ReactNode;
  /**
   * A part of the peek drawn at the peek height only, the content taking its place from half up (M23's best driver
   * row, 05 §4.9). `height` sizes the peek until the part is first measured.
   */
  peekOnly?: { node: ReactNode; height: number };
  /**
   * A first line of the peek, above `peek`, drawn at the peek height only (M26's date line, 05 §4.9). With a screen
   * reader on it stays at every height: it is the sheet's heading. `height` as for `peekOnly`.
   */
  peekLead?: { node: ReactNode; height: number };
  /** The screen's ActionBar, pinned under the sheet at every height. */
  bar: ReactNode;
  /** The half and full content (lists), scrolling under the bar. */
  children?: ReactNode;
  /** False when the children are one `SheetFlatList`, which scrolls itself; the sheet then adds no scroll view. */
  scrolls?: boolean;
  /**
   * At large text, caps a summary that would take the whole page (the trip sheet). Not for a sheet whose summary
   * must be in view as it opens (the trip day's pick-up code and buttons).
   */
  capPeek?: boolean;
  /** The height it opens at: peek, or full when the map cannot load (M17 States). */
  initialIndex?: SheetIndex;
  /** The height it settled on, with that height in dp: the screen hides its map buttons at full. */
  onIndexChange?: (index: SheetIndex, height: number) => void;
  testID?: string;
}

export function AppBottomSheet({
  name,
  peek,
  peekOnly,
  peekLead,
  bar,
  children,
  scrolls = true,
  capPeek = false,
  initialIndex = 0,
  onIndexChange,
  testID = 'app-bottom-sheet',
}: AppBottomSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { height: window, fontScale } = useWindowDimensions();
  const head = useTopOffset();
  const screen = window - head; // the ribbon's head is above the sheet's page
  const insets = useSafeAreaInsets();
  const sheet = useRef<BottomSheet>(null);
  const [index, setIndex] = useState<SheetIndex>(initialIndex);
  // The height it opens at: the screen's, or full once a screen reader is known to be on.
  const [start, setStart] = useState<SheetIndex>(initialIndex);
  const [barHeight, setBarHeight] = useState(FIRST_BAR);
  const [peekHeight, setPeekHeight] = useState(FIRST_PEEK);
  const [onlyHeight, setOnlyHeight] = useState<number>();
  const [leadHeight, setLeadHeight] = useState<number>();
  const reader = useScreenReader(); // also when it is turned on with the sheet open
  const snapPoints = sheetSnapPoints({
    screen,
    head,
    insetTop: insets.top,
    bar: barHeight,
    peek:
      peekHeight +
      (peekOnly === undefined ? 0 : (onlyHeight ?? peekOnly.height)) +
      (peekLead === undefined ? 0 : (leadHeight ?? peekLead.height)),
    cap: capPeek && scrolls && fontScale >= STACK_AT,
  });

  // The screen hears the height the sheet rests at, again when a measure changes it.
  const height = snapPoints[index];
  useEffect(() => {
    onIndexChange?.(index, height);
  }, [index, height]); // eslint-disable-line react-hooks/exhaustive-deps
  const said = useRef(initialIndex);
  useEffect(() => {
    if (said.current === index) return;
    said.current = index;
    // What a screen reader hears as the sheet comes to rest (07 §5.10).
    const named = { name: name ?? t('sheet.name.a11y') };
    AccessibilityInfo.announceForAccessibility(
      index === 0
        ? t('sheet.height.peek.a11y', named)
        : index === 1
          ? t('sheet.height.half.a11y', named)
          : t('sheet.height.full.a11y', named),
    );
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps
  // The height to come back to while the keyboard is up (B06); null while it is down.
  const held = useRef<SheetIndex | null>(null);
  const settle = (next: SheetIndex) => setIndex(next);
  // Where the sheet starts to go. After a swipe with the keyboard up this comes before the keyboard's hide, and
  // onChange only after it. A lower height is the member's own choice; full is the library making room.
  const heading = (_from: number, to: number) => {
    if (held.current !== null && (to === 0 || to === 1)) held.current = to;
  };
  // Below full the library locks the scroll where it is, so the peek's summary must be back first.
  const scroll = useRef<BottomSheetScrollViewMethods>(null);
  useEffect(() => {
    if (index < 2) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [index]);
  const snapTo = (next: SheetIndex) => {
    sheet.current?.snapToIndex(next);
    setIndex(next);
  };
  const now = useRef(index);
  useEffect(() => {
    now.current = index;
  }, [index]);
  // The library's own "restore" lands on full here, so the sheet goes back itself.
  useEffect(() => {
    const ios = Platform.OS === 'ios'; // Android has no "will" events
    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => {
      held.current ??= now.current;
    });
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      const back = held.current;
      held.current = null;
      if (back !== null) snapTo(back);
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  // With a screen reader on the sheet opens at full: its list is the map's text form (05 §4.9).
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled().then(
      (on) => {
        if (!live || !on) return;
        said.current = 2; // it opens there: no change to announce
        setStart(2);
        setIndex(2);
      },
      () => undefined, // unknown: the screen's own height stands
    );
    return () => {
      live = false;
    };
  }, []);
  const step = () => snapTo(((index + 1) % 3) as SheetIndex);
  const actions = [
    ...(index < 2 ? [{ name: 'showMore', label: t('sheet.expand.a11y') }] : []),
    ...(index > 0 ? [{ name: 'showLess', label: t('sheet.collapse.a11y') }] : []),
  ];
  const measure = (set: (height: number) => void) => (event: LayoutChangeEvent) => {
    const height = Math.ceil(event.nativeEvent.layout.height);
    if (height > 0) set(height);
  };

  const summary = (
    <>
      <View testID={`${testID}-peek`}>
        {peekLead === undefined || (index !== 0 && !reader) ? null : (
          <View onLayout={measure(setLeadHeight)}>{peekLead.node}</View>
        )}
        <View onLayout={measure(setPeekHeight)}>{peek}</View>
      </View>
      {peekOnly === undefined || index !== 0 ? null : (
        <View onLayout={measure(setOnlyHeight)}>{peekOnly.node}</View>
      )}
    </>
  );

  return (
    <View testID={testID} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <BottomSheet
        // A new sheet for a new opening height: the library drops an index changed before it has mounted.
        key={start}
        ref={sheet}
        index={start}
        snapPoints={snapPoints}
        enableDynamicSizing={false}
        onChange={(next: number) => {
          if (next === 0 || next === 1 || next === 2) settle(next);
        }}
        onAnimate={heading}
        handleComponent={null}
        backgroundComponent={Background}
        backgroundStyle={{
          backgroundColor: theme.colors.surface,
          borderTopStartRadius: theme.radius.xl,
          borderTopEndRadius: theme.radius.xl,
          boxShadow: UP_SHADOW,
        }}
        accessible={false}
      >
        <View testID={`${testID}-content`} style={{ flex: 1 }}>
          <Pressable
            testID={`${testID}-handle`}
            accessibilityRole="button"
            accessibilityLabel={index === 2 ? t('sheet.collapse.a11y') : t('sheet.expand.a11y')}
            // iOS only: for a state, Android adds its own expand and collapse actions, which never reach JS.
            accessibilityState={Platform.OS === 'ios' ? { expanded: index > 0 } : undefined}
            accessibilityActions={actions}
            onAccessibilityAction={({ nativeEvent }) => {
              if (nativeEvent.actionName === 'showMore' && index < 2)
                snapTo((index + 1) as SheetIndex);
              if (nativeEvent.actionName === 'showLess' && index > 0)
                snapTo((index - 1) as SheetIndex);
            }}
            onPress={step}
            style={{
              height: HANDLE_ROW,
              minWidth: HANDLE_ROW,
              paddingHorizontal: theme.space['4'],
              alignSelf: 'center',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: GRABBER_WIDTH,
                height: GRABBER_HEIGHT,
                borderRadius: theme.radius.full,
                backgroundColor: theme.colors.onSurfaceVariant,
              }}
            />
          </Pressable>
          {scrolls ? (
            // The peek scrolls with the rest: at large text it can be taller than the sheet (the trip card),
            // and outside the scroll view it would hold what is under it out of reach.
            <BottomSheetScrollView
              ref={scroll}
              testID={`${testID}-scroll`}
              keyboardShouldPersistTaps="handled" // a tap in the peek still acts with the keyboard up
              contentContainerStyle={{ paddingBottom: barHeight }}
            >
              {summary}
              {children}
            </BottomSheetScrollView>
          ) : (
            <BarHeight.Provider value={barHeight}>
              {summary}
              {children}
            </BarHeight.Provider>
          )}
        </View>
      </BottomSheet>
      <View
        testID={`${testID}-bar`}
        onLayout={measure(setBarHeight)}
        style={{ position: 'absolute', start: 0, end: 0, bottom: 0 }}
      >
        {bar}
      </View>
    </View>
  );
}
