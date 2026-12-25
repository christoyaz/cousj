// AppSnackbar (07 §5.10, §11.3; 05 §4.6 `Toast`; S0-67): Paper's Snackbar, which draws the inverse colours,
// the 48 dp bar and the fade. It confirms a reversible action ("Request sent") and can offer one action
// ("Undo"). The message is AppText in the secondary role and wraps. The action is our own text button, 48 dp
// and never cut, at most half the bar, with a focus ring, in place of Paper's Button (40 dp, one line;
// src/ui/OVERRIDES.md); a press calls it and dismisses. It stays 4 s, or 10 s with an action or while a
// screen reader is on: the time is ours, because Paper fixes its own before the screen reader has answered.
// A new showing mounts Paper's Snackbar afresh, starts the count and is announced, once: the snackbar
// announces itself on both platforms and switches Paper's live region off, since a live region reads every
// change of its text (07 §5.11's countdown). A text that changes while it shows does neither. It sits 8 dp
// from the bottom of the view the screen puts it in; the bottom inset is the screen's (8 dp above its
// ActionBar).
import { useScreenReader } from '../lib/useScreenReader';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { Snackbar, TouchableRipple } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { AppText } from './AppText';
import { withAlpha } from './colour';
import { RIPPLE, hiddenFromAccessibility } from './state';

/** How long a snackbar stays (07 §5.10; 05 §4.6 `Toast`). */
const SHORT_MS = 4_000;
/** With an action, or while a screen reader is on (07 §5.10; 05 §4.6 `Toast`). */
const LONG_MS = 10_000;
/**
 * Snackbars are at 07 §3.6's level 3: 6 dp on Android (the tokens' elevation.3). Paper's Surface draws its
 * levels at 0, 3, 6, 9, 12 and 15 dp there, so its level 2 is the 6 dp; on iOS its level 3 is the nearer
 * shadow to the token's (src/ui/OVERRIDES.md).
 */
const PAPER_LEVEL = { android: 2, ios: 3 } as const;
/** Paper's Snackbar fades in over 200 ms × theme.animation.scale, and out over half of that (Snackbar.tsx). */
const PAPER_FADE_IN_MS = 200;

export interface SnackbarAction {
  label: string;
  onPress: () => void;
}

export interface AppSnackbarProps {
  visible: boolean;
  message: string;
  /** Called when the time is up and after the action: the screen then sets `visible` to false. */
  onDismiss: () => void;
  action?: SnackbarAction;
  testID?: string;
}

/** The action: a text button in inversePrimary, as AppButton builds its own, with its focus ring. */
function ActionButton({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const theme = useAppTheme();
  const [focused, setFocused] = useState(false);
  const ink = theme.colors.inversePrimary;
  return (
    // At most half the bar, so a long label wraps and the message keeps its place.
    <View testID={`${testID}-box`} style={{ maxWidth: '50%', flexShrink: 1 }}>
      <TouchableRipple
        borderless
        onPress={onPress}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        rippleColor={withAlpha(ink, RIPPLE)}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{
          minHeight: theme.size.buttonMd,
          minWidth: theme.size.touchMin,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: theme.radius.full,
          paddingVertical: theme.space['2'],
          paddingHorizontal: theme.space['3'],
        }}
        testID={testID}
      >
        <AppText role="buttonText" style={{ color: ink, flexShrink: 1, textAlign: 'auto' }}>
          {label}
        </AppText>
      </TouchableRipple>
      {focused ? (
        // On the action's own edge, not outside it as AppButton's ring: all of it stays on the inverse
        // surface, where inversePrimary shows (primary would not).
        <View
          testID={`${testID}-focus`}
          pointerEvents="none"
          {...hiddenFromAccessibility}
          style={{
            position: 'absolute',
            top: theme.space['0'],
            bottom: theme.space['0'],
            start: theme.space['0'],
            end: theme.space['0'],
            borderWidth: theme.size.focusRing,
            borderColor: ink,
            borderRadius: theme.radius.full,
          }}
        />
      ) : null}
    </View>
  );
}

export function AppSnackbar({
  visible,
  message,
  onDismiss,
  action,
  testID = 'app-snackbar',
}: AppSnackbarProps) {
  const theme = useAppTheme();
  const screenReader = useScreenReader();
  const duration = action !== undefined || screenReader ? LONG_MS : SHORT_MS;

  // The newest onDismiss and text: a screen that renders again, or changes the text while the snackbar
  // shows, neither starts the time over nor is announced again.
  const latest = useRef({ onDismiss, message });
  useEffect(() => {
    latest.current = { onDismiss, message };
  }, [onDismiss, message]);
  useEffect(() => {
    if (!visible) return undefined;
    const timer = setTimeout(() => latest.current.onDismiss(), duration);
    return () => clearTimeout(timer);
  }, [visible, duration]);
  useEffect(() => {
    if (!visible) return;
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(latest.current.message, {
        queue: true,
      });
    } else {
      AccessibilityInfo.announceForAccessibility(latest.current.message);
    }
  }, [visible]);

  // A new showing mounts Paper's Snackbar afresh: brought back while it still fades out, Paper's own
  // would end that fade hidden and draw nothing (Snackbar.tsx, handleOnVisible).
  const [showing, setShowing] = useState({ visible, count: 0 });
  if (showing.visible !== visible) {
    setShowing({ visible, count: visible ? showing.count + 1 : showing.count });
  }

  // 07 §3.7: the snackbar comes in over motion.duration.long2. Paper has no duration prop: its scale is
  // multiplied, so reduced motion (scale 0) still stops the fade.
  const scale = (theme.motion.duration.long2 / PAPER_FADE_IN_MS) * theme.animation.scale;
  const fade = useMemo(() => ({ animation: { scale } }), [scale]);

  return (
    <Snackbar
      key={showing.count}
      visible={visible}
      onDismiss={onDismiss}
      // Paper's own timer is off: ours, above, counts the time.
      duration={Number.POSITIVE_INFINITY}
      elevation={PAPER_LEVEL[Platform.OS === 'android' ? 'android' : 'ios']}
      theme={fade}
      // Paper's polite live region is off: the snackbar announces itself, above.
      accessibilityLiveRegion="none"
      // Paper adds the bottom safe-area inset under the bar: the screen owns it.
      wrapperStyle={{ paddingBottom: theme.space['0'] }}
      contentStyle={{ marginHorizontal: theme.space['0'], marginVertical: theme.space['0'] }}
      testID={testID}
    >
      <View
        style={{
          minHeight: theme.size.touchMin,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['2'],
          paddingStart: theme.space['4'],
          paddingEnd: theme.space['2'],
        }}
      >
        <AppText
          role="secondary"
          style={{
            flex: 1,
            color: theme.colors.inverseOnSurface,
            paddingVertical: theme.space['3'],
            textAlign: 'auto',
          }}
        >
          {message}
        </AppText>
        {action === undefined ? null : (
          <ActionButton
            label={action.label}
            onPress={() => {
              action.onPress();
              onDismiss();
            }}
            testID={`${testID}-action`}
          />
        )}
      </View>
    </Snackbar>
  );
}
