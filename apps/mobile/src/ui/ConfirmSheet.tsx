// ConfirmSheet (07 §5.10 as amended Sat 10 Oct 2026, S0-67, D2; ADR 0013): a confirmation with a consequence
// is a modal sheet from the bottom, `@gorhom/bottom-sheet`'s BottomSheetModal over a scrim (the `backdrop`
// token). White, the top corners `radius.xl` and a handle; the title asking the question (`sheetTitleRole`, a
// header), the body as the S8-Accept board draws it, then two full-width 56 dp buttons stacked: the action on
// top (filled, or destructive) and the way out under it (outlined `tertiary`). The scrim, back and a swipe
// down keep: they call onCancel, never the action. While the action runs (`busy`) the action shows its
// spinner, the way out is disabled and nothing closes the sheet. For the screen reader (a11y-annotations
// P9): the library's sheet, background, handle and scrim are not read (its defaults make each an English
// "adjustable" or "button" element); the sheet is drawn in a full-screen layer, a sibling of the screen,
// marked modal for iOS; focus moves to the title once the sheet is open. Hiding the screen behind it from TalkBack is
// the screen's part, which knows when its sheet is open.
import type { AppIconName } from '@cousj/design-tokens/icons';
import { tokens } from '@cousj/design-tokens';
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
  type BottomSheetBackgroundProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, BackHandler, StyleSheet, View, Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme/theme';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { SheetHandle } from './SheetHandle';
import { sheetTitleRole } from './SheetTitle';
import { hiddenFromAccessibility } from './state';
import { useBottomInset } from './useBottomInset';

/** No label: null removes the library's English "Bottom Sheet" (an absent one keeps it, "" names it). */
const NO_LABEL = null;

/** The layer the modal sheet is drawn in: the whole screen, a sibling of the screen's own views. */
function ModalLayer({ children }: { children?: ReactNode }) {
  return (
    <View
      testID="confirm-sheet-layer"
      accessibilityViewIsModal
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
    >
      {children}
    </View>
  );
}

/**
 * The sheet's surface, drawn only. The library's own BottomSheetBackground is a fixed accessible
 * "adjustable" View named "Bottom Sheet" (English), whatever the sheet's props (device, Tue 1 Dec).
 */
function Background({ pointerEvents, style }: BottomSheetBackgroundProps) {
  return (
    <View
      testID="confirm-sheet-background"
      pointerEvents={pointerEvents}
      style={style}
      {...hiddenFromAccessibility}
    />
  );
}

/** The grabber, drawn only: a confirmation has one height, so there is nothing to adjust. */
function Handle() {
  return <SheetHandle testID="confirm-sheet-handle" />;
}

export interface SheetAction {
  label: string;
  onPress: () => void;
  icon?: AppIconName;
  /** The error colours, for an action that removes or cancels something (07 §5.1 `destructive`). */
  destructive?: boolean;
  /** The action runs: its spinner shows and the sheet stays open. */
  busy?: boolean;
  /** The action cannot run yet (what it confirms has not come). */
  disabled?: boolean;
  /** The name read in place of the label (05 M31: a destructive action repeats its consequence). */
  accessibilityLabel?: string;
}

export interface ConfirmSheetProps {
  visible: boolean;
  title: string;
  body?: string;
  /** Drawn under the body: what a plain sentence cannot hold (M38's scrolling notice). */
  content?: ReactNode;
  /**
   * The content holds its own scroll box: a drag on the sheet's content then scrolls, it does not drag the sheet
   * (the handle, the scrim and back still close it).
   */
  scrollingContent?: boolean;
  confirm: SheetAction;
  cancelLabel: string;
  /** Cancel, the scrim, back and a swipe down. */
  onCancel: () => void;
  testID?: string;
}

export function ConfirmSheet({
  visible,
  title,
  body,
  content,
  scrollingContent = false,
  confirm,
  cancelLabel,
  onCancel,
  testID = 'confirm-sheet',
}: ConfirmSheetProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const foot = useBottomInset();
  const sheet = useRef<BottomSheetModal>(null);
  const heading = useRef<View>(null);
  // Mounted from the moment it opens until the library says the closing animation ended.
  const [mounted, setMounted] = useState(visible);
  const busy = confirm.busy === true;
  const latest = useRef({ visible, busy, onCancel });
  useEffect(() => {
    latest.current = { visible, busy, onCancel };
  }, [visible, busy, onCancel]);
  // The library ends the close of an unmounted sheet later: it has nothing left to report.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  const focusTitle = useCallback(() => {
    if (heading.current !== null)
      AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
  }, []);

  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      Keyboard.dismiss(); // a sheet opened under the keyboard would not be lifted (B06)
      sheet.current?.present();
    } else {
      sheet.current?.dismiss();
    }
  }, [mounted, visible]);

  useEffect(() => {
    if (!visible) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!latest.current.busy) latest.current.onCancel();
      return true;
    });
    return () => subscription.remove();
  }, [visible]);

  // The library closed the sheet: by a swipe or the scrim while it was meant to be open (a cancel), or at the
  // end of the closing animation that `visible` false started.
  const dismissed = useCallback(() => {
    setMounted(false);
    if (!gone.current && latest.current.visible) latest.current.onCancel();
  }, []);

  const backdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      // The scrim is never read (P9): the library labels it "Bottom sheet backdrop", a button.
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
      // The content is drawn once the sheet starts to open: focus its title when it is open.
      onChange={(index) => {
        if (index >= 0) focusTitle();
      }}
      enablePanDownToClose={!busy}
      enableContentPanningGesture={!scrollingContent}
      // Not one "Bottom Sheet, adjustable" element (the library's default): its content is read instead.
      // No role and no label (null removes the library's defaults): on Android a View with a role and no
      // label is named with its children's words, so the body was read twice (device, Tue 1 Dec).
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
        <View
          testID={testID}
          style={{
            paddingHorizontal: tokens.layout.gutter,
            paddingBottom: theme.space['3'] + foot,
            gap: theme.space['3'],
          }}
        >
          {/* Paper's Text gives its ref no node to focus, so the header is a View around the title. */}
          <View ref={heading} accessible accessibilityRole="header" accessibilityLabel={title}>
            <AppText
              role={sheetTitleRole()}
              accessibilityRole="none"
              style={{ color: theme.colors.onSurface }}
            >
              {title}
            </AppText>
          </View>
          {body === undefined ? null : (
            <AppText role="body" style={{ color: theme.colors.onSurface }}>
              {body}
            </AppText>
          )}
          {content}
          <View style={{ gap: theme.space['3'], marginTop: theme.space['2'] }}>
            <AppButton
              size="lg"
              variant={confirm.destructive === true ? 'destructive' : 'primary'}
              label={confirm.label}
              accessibilityLabel={confirm.accessibilityLabel}
              icon={confirm.icon}
              loading={busy}
              disabled={confirm.disabled}
              // A field of this sheet goes with it.
              onPress={() => {
                Keyboard.dismiss();
                confirm.onPress();
              }}
              testID={`${testID}-confirm`}
            />
            <AppButton
              size="lg"
              variant="tertiary"
              label={cancelLabel}
              disabled={busy}
              onPress={onCancel}
              testID={`${testID}-cancel`}
            />
          </View>
        </View>
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}
