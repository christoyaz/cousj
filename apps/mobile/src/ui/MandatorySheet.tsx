// MandatorySheet (05 M11 S0-88; 07 §5.10's sheet; ADR 0013): a modal sheet from the bottom that only its own
// content closes, for "How CoUSJ works": the scrim, the Android back button and a swipe down do nothing, so
// the caller hides it (visible false) from a button inside. The wrap-up (M40) gives `onBack`: there Android's Back
// closes it as its own Done does, so a member is never stuck under the scrim (ADR 0036). ConfirmSheet's frame: white, the top corners
// `radius.xl`, a handle that is drawn only, over the `backdrop` scrim. For the screen reader (a11y-annotations
// P9): the library's sheet, background, handle and scrim are not read; the sheet is drawn in a full-screen
// layer marked modal for iOS; onOpen runs once it is open, so the caller moves focus to its title. Hiding the
// screen behind it from TalkBack is the screen's part.
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
  type BottomSheetBackgroundProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, StyleSheet, View, Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme/theme';
import { hiddenFromAccessibility } from './state';
import { SheetHandle } from './SheetHandle';
import { useBottomInset } from './useBottomInset';

/** No label: null removes the library's English "Bottom Sheet" (an absent one keeps it). */
const NO_LABEL = null;

function ModalLayer({ children }: { children?: ReactNode }) {
  return (
    <View accessibilityViewIsModal pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {children}
    </View>
  );
}

function Background({ pointerEvents, style }: BottomSheetBackgroundProps) {
  return <View pointerEvents={pointerEvents} style={style} {...hiddenFromAccessibility} />;
}

// A wrapper, so the library's handle props never reach ours.
function Handle() {
  return <SheetHandle testID="mandatory-sheet.handle" />;
}

export interface MandatorySheetProps {
  visible: boolean;
  children: ReactNode;
  /** Runs once the sheet is open: move focus to its title. */
  onOpen?: () => void;
  /** What Android's Back does; without it Back does nothing. */
  onBack?: (() => void) | undefined;
  testID?: string;
}

export function MandatorySheet({
  visible,
  children,
  onOpen,
  onBack,
  testID = 'mandatory-sheet',
}: MandatorySheetProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const bottom = useBottomInset();
  const sheet = useRef<BottomSheetModal>(null);
  const [mounted, setMounted] = useState(visible);
  const latest = useRef({ visible, onOpen, onBack });
  useEffect(() => {
    latest.current = { visible, onOpen, onBack };
  }, [visible, onOpen, onBack]);

  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      Keyboard.dismiss(); // a sheet opened under the keyboard would not be lifted (B06)
      sheet.current?.present();
    } else sheet.current?.dismiss();
  }, [mounted, visible]);

  // Back never leaves the page while the sheet is up: it does nothing (S0-88: only its own button closes it), or what
  // the caller says. Read at the press, not listened to again: the newest listener answers first, and that must stay
  // one the content added later (the contest, M41).
  useEffect(() => {
    if (!visible) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current.onBack?.();
      return true;
    });
    return () => subscription.remove();
  }, [visible]);

  // The library ended a close. Shown again while it was closing: present it again, so it is never left
  // meant to be up but unmounted (the screen behind hidden, Got it out of reach).
  const dismissed = useCallback(() => {
    if (latest.current.visible) sheet.current?.present();
    else setMounted(false);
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
          pressBehavior="none"
          style={[props.style, { backgroundColor: theme.colors.backdrop }]}
        />
      </View>
    ),
    [theme.colors.backdrop],
  );

  if (!mounted) return null;
  return (
    <BottomSheetModal
      ref={sheet}
      onDismiss={dismissed}
      onChange={(index) => {
        if (index >= 0) latest.current.onOpen?.();
      }}
      enablePanDownToClose={false}
      // The sheet is not dragged, and a drag on its content would take the scroll of a ScrollView inside it
      // (the contest, M41) and only over-drag the sheet.
      enableContentPanningGesture={false}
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
        <View testID={testID} style={{ paddingBottom: bottom }}>
          {children}
        </View>
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}
