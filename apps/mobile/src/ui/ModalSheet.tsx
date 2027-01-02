// ModalSheet (07 `AppBottomSheet`, the modal form; ADR 0013): a sheet from the bottom over a scrim, holding a
// screen's own content (M27 "Request a seat" over M26, M35 the person card), drawn as ConfirmSheet draws its
// surface: `@gorhom/bottom-sheet`'s BottomSheetModal in the SheetHost's provider, white, the top corners
// `radius.xl`, a handle that is drawn only, the scrim never read. The content brings its own title and actions.
// The scrim, back and a swipe down close it (onDismiss), except while `busy` (a write runs).
import { tokens } from '@cousj/design-tokens';
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
  type BottomSheetBackgroundProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Pressable,
  StyleSheet,
  View,
  Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme/theme';
import { SheetTitleContext } from './SheetTitle';
import { SheetHandle } from './SheetHandle';
import { hiddenFromAccessibility } from './state';
import { useBottomInset } from './useBottomInset';

/** No label: null removes the library's English "Bottom Sheet" (an absent one keeps it, "" names it). */
const NO_LABEL = null;

// Throwaway (never merged): one press changes one real host prop (nativeID) of the sheet's content, so React makes one
// commit. Outside the sheet's body, so it can be pressed when the body is gone.
let poke: (() => void) | undefined;

function PokedContent({
  testID,
  style,
  children,
}: {
  testID: string;
  style: object;
  children: ReactNode;
}) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    poke = () => {
      setCount((now) => now + 1);
    };
    return () => {
      poke = undefined;
    };
  }, []);
  return (
    <View testID={testID} nativeID={`poke-${String(count)}`} style={style}>
      {children}
    </View>
  );
}

function ModalLayer({ children }: { children?: ReactNode }) {
  return (
    <View accessibilityViewIsModal pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {children}
      <Pressable
        testID="sheet-poke"
        onPress={() => poke?.()}
        style={{ position: 'absolute', top: 120, start: 0, width: 48, height: 48 }}
      />
    </View>
  );
}

function Background({ pointerEvents, style }: BottomSheetBackgroundProps) {
  return <View pointerEvents={pointerEvents} style={style} {...hiddenFromAccessibility} />;
}

function Handle() {
  return <SheetHandle />;
}

export interface ModalSheetProps {
  visible: boolean;
  /** The scrim, back and a swipe down; never while `busy`. */
  onDismiss: () => void;
  busy?: boolean;
  children: ReactNode;
  testID?: string;
}

export function ModalSheet({
  visible,
  onDismiss,
  busy = false,
  children,
  testID = 'modal-sheet',
}: ModalSheetProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const foot = useBottomInset();
  const sheet = useRef<BottomSheetModal>(null);
  const [mounted, setMounted] = useState(visible);
  const latest = useRef({ visible, busy, onDismiss });
  useEffect(() => {
    latest.current = { visible, busy, onDismiss };
  }, [visible, busy, onDismiss]);
  // The library ends the close of an unmounted sheet later: it has nothing left to report.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  // The content's SheetTitle: the screen reader's focus goes to it once the sheet is open.
  const title = useRef<View | null>(null);
  const holdTitle = useCallback((node: View | null) => {
    title.current = node;
  }, []);
  const focusTitle = useCallback((index: number) => {
    if (index >= 0 && title.current !== null)
      AccessibilityInfo.sendAccessibilityEvent(title.current, 'focus');
  }, []);

  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      Keyboard.dismiss(); // a sheet opened under the keyboard would not be lifted (B06)
      sheet.current?.present();
    } else sheet.current?.dismiss();
  }, [mounted, visible]);

  useEffect(() => {
    if (!visible) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!latest.current.busy) latest.current.onDismiss();
      return true;
    });
    return () => subscription.remove();
  }, [visible]);

  const dismissed = useCallback(() => {
    setMounted(false);
    if (!gone.current && latest.current.visible) latest.current.onDismiss();
  }, []);

  const backdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <View {...hiddenFromAccessibility} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <BottomSheetBackdrop
          {...props}
          accessible={false}
          appearsOnIndex={0}
          disappearsOnIndex={-1}
          opacity={1}
          pressBehavior={busy ? 'none' : 'close'}
          style={[props.style, { backgroundColor: theme.colors.backdrop }]}
        />
      </View>
    ),
    [busy, theme.colors.backdrop],
  );

  if (!mounted) return null;
  return (
    <BottomSheetModal
      ref={sheet}
      onDismiss={dismissed}
      onChange={focusTitle}
      enablePanDownToClose={!busy}
      topInset={insets.top}
      // Back down once the keyboard goes (B06).
      keyboardBlurBehavior="restore"
      accessible={false}
      accessibilityRole={null}
      accessibilityLabel={NO_LABEL}
      containerComponent={ModalLayer}
      handleComponent={Handle}
      backgroundComponent={Background}
      backdropComponent={backdrop}
      backgroundStyle={{
        backgroundColor: theme.colors.surface,
        borderTopStartRadius: theme.radius.xl,
        borderTopEndRadius: theme.radius.xl,
      }}
    >
      {/* Scrolls when large text makes it taller than the window; a button works with the keyboard up. */}
      <BottomSheetScrollView keyboardShouldPersistTaps="handled" bounces={false}>
        <PokedContent testID={testID} style={{ paddingBottom: foot + tokens.layout.gutter / 2 }}>
          <SheetTitleContext.Provider value={holdTitle}>{children}</SheetTitleContext.Provider>
        </PokedContent>
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}
