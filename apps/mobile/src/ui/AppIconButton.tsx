// AppIconButton (07 §5.1, §4): Paper's IconButton, a 24 dp glyph by its semantic name in a 48 dp round
// container (Paper's is 40 dp with a 6 dp margin; src/ui/OVERRIDES.md). An icon alone needs an accessible
// name, so the type requires it. `outlined` is the white button with a 1 dp outlineVariant edge, as the
// route card's swap button is drawn (07 §5.2, S0-68). `filled` is navy with a white glyph, the chat's send
// button (S0-120); disabled, its fill is surfaceDisabled (Paper keeps a custom fill when disabled). The
// emergency button is the back button's shape and comes with trip day (X5). A 2 dp primary ring shows while it
// has keyboard or switch focus, as on AppButton.
import { icons, type AppIconName } from '@cousj/design-tokens/icons';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { IconButton, Surface } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import type { IconColour } from './AppIcon';
import { hiddenFromAccessibility } from './state';

export interface AppIconButtonProps {
  icon: AppIconName;
  /** What the button does, read aloud: the icon has no text beside it. */
  accessibilityLabel: string;
  onPress: () => void;
  color?: IconColour;
  outlined?: boolean;
  /** Over a map: white with a soft shadow and no edge (07 §3.5; the S3-MapSheet board). */
  floating?: boolean;
  /** The outlined form's edge in outline instead of outlineVariant (the stepper, as M30 draws it). */
  strongEdge?: boolean;
  filled?: boolean;
  disabled?: boolean;
  testID?: string;
}

export function AppIconButton({
  icon,
  accessibilityLabel,
  onPress,
  color,
  outlined = false,
  floating = false,
  strongEdge = false,
  filled = false,
  disabled = false,
  testID = 'app-icon-button',
}: AppIconButtonProps) {
  const theme = useAppTheme();
  const size = theme.size.touchMin;
  // The back arrow is navy on Android and the label colour on iOS (07 §5.12); other glyphs are grey.
  const back = Platform.OS === 'ios' ? 'onSurface' : 'primary';
  const glyph = color ?? (floating || icon === 'back' ? back : 'onSurfaceVariant');
  const ring = theme.size.focusRing;
  const [focused, setFocused] = useState(false);
  const fill = filled
    ? disabled
      ? theme.colors.surfaceDisabled
      : theme.colors.primary
    : outlined || floating
      ? theme.colors.surface
      : undefined;
  const button = (
    <IconButton
      icon={icons[icon].mdi ?? ''}
      size={theme.size.iconMd}
      iconColor={
        disabled
          ? theme.colors.onSurfaceDisabled
          : filled
            ? theme.colors.onPrimary
            : theme.colors[glyph]
      }
      containerColor={fill}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      disabled={disabled}
      testID={testID}
      // The pressable itself is 48 × 48, on both platforms (Paper sizes only its Surface).
      contentStyle={{ width: size, height: size }}
      style={{
        width: size,
        height: size,
        margin: 0,
        borderRadius: theme.radius.full,
        borderWidth: outlined ? 1 : 0,
        borderColor: strongEdge ? theme.colors.outline : theme.colors.outlineVariant,
      }}
    />
  );
  return (
    // Floating, the box is a view of its own, so the circle's elevation stays inside it: a badge drawn after
    // the button stays on top on Android.
    <View testID={`${testID}-box`} collapsable={!floating} style={{ width: size, height: size }}>
      {floating ? (
        <Surface
          testID={`${testID}-float`}
          elevation={2}
          style={{ borderRadius: theme.radius.full }}
        >
          {button}
        </Surface>
      ) : (
        button
      )}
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
