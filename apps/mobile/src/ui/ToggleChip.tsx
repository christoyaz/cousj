// ToggleChip (05 §4.6; 07 §5.7): a chip that is on or off, read as a checkbox (checked or not), or as a radio
// that reports checked and selected when chosen (below). Our own
// composite on Paper's TouchableRipple, because Paper's Chip is read as a button with "selected" and cuts its
// label to one line (src/ui/OVERRIDES.md). It is drawn as Material 3's filter chip in Paper's colours: off,
// a 1 dp outline; on, the secondaryContainer tint with an 18 dp check. The pill is 32 dp high at least and
// grows with its label, which wraps; the hitSlop makes the target 48 dp. As a radio (DateChips, B28) it is one
// choice of a group, read as a radio that reports checked and selected when chosen, neither when not (B36).
import { Platform, View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';
import { withAlpha } from './colour';
import { DISABLED, RIPPLE } from './state';

export interface ToggleChipProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** A colour the label names, drawn as a dot before it (the car colours, X1-4). */
  swatch?: string;
  /** A radio in a group of chips (DateChips); a checkbox by default. */
  kind?: 'checkbox' | 'radio';
  testID?: string;
}

export function ToggleChip({
  label,
  checked,
  onChange,
  disabled = false,
  swatch,
  kind = 'checkbox',
  testID = 'toggle-chip',
}: ToggleChipProps) {
  const theme = useAppTheme();
  const height = theme.space['7']; // 32 dp, Material 3's chip
  const slop = (theme.size.touchMin - height) / 2;
  const ink = disabled
    ? theme.colors.onSurfaceDisabled
    : checked
      ? theme.colors.onSecondaryContainer
      : Platform.OS === 'ios'
        ? theme.colors.onSurfaceVariant
        : theme.colors.onSurface;
  const edge = checked ? theme.colors.secondaryContainer : theme.colors.outline;
  // Disabled, a checked chip is greyed whole, 07 §3.8: the check at 38 % like the label, the fill at 12 %
  // (the retro review of #81, B01b).
  const fill = checked
    ? disabled
      ? theme.colors.surfaceDisabled
      : theme.colors.secondaryContainer
    : theme.colors.surface;
  return (
    <TouchableRipple
      borderless
      onPress={() => onChange(!checked)}
      disabled={disabled}
      rippleColor={withAlpha(theme.colors.onSurfaceVariant, RIPPLE)}
      accessibilityRole={kind}
      accessibilityLabel={label}
      // A radio is also `selected` when chosen (the a11y annotations of M12; B36).
      accessibilityState={{ checked, disabled, selected: kind === 'radio' ? checked : undefined }}
      hitSlop={{ top: slop, bottom: slop }}
      style={{ borderRadius: theme.radius.full, alignSelf: 'flex-start' }}
    >
      <View
        testID={testID}
        style={{
          minHeight: height,
          minWidth: theme.size.touchMin,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: theme.space['2'],
          paddingVertical: theme.space['1'],
          paddingStart: checked ? theme.space['2'] : theme.space['4'],
          paddingEnd: theme.space['4'],
          borderRadius: theme.radius.full,
          borderWidth: 1,
          borderColor: disabled ? theme.colors.surfaceDisabled : edge,
          backgroundColor: fill,
        }}
      >
        {checked ? (
          <View testID={`${testID}-check`}>
            <AppIcon
              name="accept"
              size="sm"
              color={disabled ? 'onSurfaceDisabled' : 'onSecondaryContainer'}
            />
          </View>
        ) : null}
        {swatch === undefined ? null : (
          <View
            testID={`swatch-${testID}`}
            style={{
              width: theme.space['4'],
              height: theme.space['4'],
              borderRadius: theme.radius.full,
              borderWidth: 1,
              borderColor: theme.colors.outline,
              backgroundColor: swatch,
              opacity: disabled ? DISABLED : 1,
            }}
          />
        )}
        <AppText
          // Android's chip label is 14/20 medium (the M16 board); iOS keeps its chip style.
          role={Platform.OS === 'ios' ? 'chip' : 'buttonText'}
          style={{ color: ink, flexShrink: 1, textAlign: 'auto' }}
        >
          {label}
        </AppText>
      </View>
    </TouchableRipple>
  );
}
