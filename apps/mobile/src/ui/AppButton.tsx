// AppButton (07 §5.1, §11.3; S0-60): our own composite of Paper's Surface and TouchableRipple, because Paper's
// Button reads labelLarge for every button and cuts its label to one line. The colours are those of the Paper
// Button mode each variant names (src/ui/OVERRIDES.md). md is at least 48 dp high, lg at least 56 and full
// width (the ActionBar's button); the label is AppText in the size's role with no numberOfLines, so it wraps
// and the button grows. Loading keeps the label, puts a 16 dp spinner in place of the icon and makes the
// button busy and disabled. A 2 dp primary ring shows while it has keyboard or switch focus. Emergency is not
// a variant: it is an icon button (S0-113b). Press feedback is Paper's ripple (07 §3.8): nothing animates.
// destructiveText is the text button in the `error` ink: a card's red text Withdraw or Remove my request
// (05 M13, S0-99, S0-107; decisions log, B33).
import type { AppIconName } from '@cousj/design-tokens/icons';
import { useState } from 'react';
import { View, type ViewStyle } from 'react-native';
import { ActivityIndicator, Surface, TouchableRipple } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { AppIcon, type IconColour } from './AppIcon';
import { AppText, type TextRole } from './AppText';
import { withAlpha } from './colour';
import { RIPPLE, hiddenFromAccessibility } from './state';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'text'
  | 'destructive'
  | 'destructiveText'
  | 'destructiveOutlined';
export type ButtonSize = 'md' | 'lg';

/** The fill and the ink of each variant, as Paper's Button paints its mode (07 §5.1's table). */
const LOOK: Record<ButtonVariant, { fill: IconColour | 'transparent'; ink: IconColour }> = {
  primary: { fill: 'primary', ink: 'onPrimary' }, // mode contained
  secondary: { fill: 'secondaryContainer', ink: 'onSecondaryContainer' }, // contained-tonal
  tertiary: { fill: 'surface', ink: 'primary' }, // outlined, on a white fill as drawn
  text: { fill: 'transparent', ink: 'link' }, // text, ext.link ink
  destructive: { fill: 'error', ink: 'onError' }, // contained, error colours
  destructiveText: { fill: 'transparent', ink: 'error' }, // text, in the error ink
  destructiveOutlined: { fill: 'surface', ink: 'error' }, // outlined as tertiary, in the error ink (M32)
};

export interface AppButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: AppIconName;
  disabled?: boolean;
  /** The label stays, a spinner replaces the icon, and the button is busy and disabled. */
  loading?: boolean;
  /**
   * The name a screen reader says, when the visible label needs its context ("Unblock" in a row of
   * members). It must contain the visible label (WCAG 2.5.3); without it the label is the name.
   */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** For a button that opens and closes something: whether it is open. */
  expanded?: boolean;
  testID?: string;
  /** A text button that closes a page takes the large label (M21's Done). */
  largeLabel?: boolean;
}

export function AppButton({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  disabled = false,
  loading = false,
  accessibilityLabel,
  accessibilityHint,
  expanded,
  testID = 'app-button',
  largeLabel = false,
}: AppButtonProps) {
  const theme = useAppTheme();
  const [focused, setFocused] = useState(false);
  const inactive = disabled || loading;
  const look = LOOK[variant];
  const ink = inactive ? theme.colors.onSurfaceDisabled : theme.colors[look.ink];
  const textual = variant === 'text' || variant === 'destructiveText';
  const outlined = variant === 'tertiary' || variant === 'destructiveOutlined';
  const role: TextRole = largeLabel
    ? 'buttonLarge'
    : textual
      ? 'buttonText'
      : size === 'lg'
        ? 'buttonLarge'
        : 'button';
  const fill =
    look.fill === 'transparent'
      ? 'transparent'
      : inactive && !outlined
        ? theme.colors.surfaceDisabled
        : theme.colors[look.fill];
  const surface: ViewStyle = {
    backgroundColor: fill,
    borderRadius: theme.radius.full,
    borderWidth: outlined ? 1 : 0,
    borderColor: inactive ? theme.colors.surfaceDisabled : theme.colors.outline,
    alignSelf: size === 'lg' ? 'stretch' : undefined,
  };
  const content: ViewStyle = {
    minHeight: size === 'lg' ? theme.size.buttonLg : theme.size.buttonMd,
    // The outlined button's edges lie over its height, so it stands as tall as the filled one.
    marginVertical: -(surface.borderWidth ?? 0),
    minWidth: theme.size.touchMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space['2'],
    paddingVertical: theme.space['2'],
    paddingHorizontal: textual ? theme.space['3'] : theme.space['6'],
  };
  const spinner = theme.space['4']; // 16 dp (07 §5.1)
  const ring = theme.size.focusRing;

  return (
    <View testID={`${testID}-box`} style={{ alignSelf: surface.alignSelf }}>
      <Surface elevation={0} style={surface}>
        <TouchableRipple
          borderless
          onPress={onPress}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          disabled={inactive}
          rippleColor={withAlpha(theme.colors[look.ink], RIPPLE)}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityHint={accessibilityHint}
          accessibilityState={{
            disabled: inactive,
            busy: loading,
            ...(expanded === undefined ? null : { expanded }),
          }}
          style={[{ borderRadius: theme.radius.full }, content]}
          testID={testID}
        >
          <>
            {loading ? (
              <View testID={`${testID}-spinner`} style={{ width: spinner, height: spinner }}>
                <ActivityIndicator size={spinner} color={ink} />
              </View>
            ) : icon !== undefined ? (
              <View testID={`${testID}-icon`}>
                <AppIcon name={icon} size="sm" color={inactive ? 'onSurfaceDisabled' : look.ink} />
              </View>
            ) : null}
            <AppText role={role} style={{ color: ink, flexShrink: 1, textAlign: 'auto' }}>
              {label}
            </AppText>
          </>
        </TouchableRipple>
      </Surface>
      {focused ? (
        <View
          testID={`${testID}-focus`}
          pointerEvents="none"
          {...hiddenFromAccessibility}
          style={{
            position: 'absolute',
            top: -2 * ring,
            bottom: -2 * ring,
            start: -2 * ring,
            end: -2 * ring,
            borderWidth: ring,
            borderColor: theme.colors.primary,
            borderRadius: theme.radius.full,
          }}
        />
      ) : null}
    </View>
  );
}
