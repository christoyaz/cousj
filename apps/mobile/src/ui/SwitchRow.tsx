// SwitchRow (05 M16 "Every week", S0-101; 07 §5.7): a whole-row press target with a label, an optional supporting
// line under it and a switch at the end, read as one switch (on or off) named by its label, as ToggleChip is
// read as one checkbox. Paper's Switch draws the track and the thumb in the theme's colours and is skipped by
// the screen reader, so the row alone is the control; its target is 48 dp. Disabled, the content shows at 38 %
// (07 §3.8) and a press does nothing. The supporting line is a visible sentence, read after the name.
import { View } from 'react-native';
import { Switch, TouchableRipple } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { AppText } from './AppText';
import { withAlpha } from './colour';
import { DISABLED, RIPPLE, hiddenFromAccessibility } from './state';

export interface SwitchRowProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** A muted line under the label, drawn when given. */
  supporting?: string;
  disabled?: boolean;
  testID?: string;
}

export function SwitchRow({
  label,
  checked,
  onChange,
  supporting,
  disabled = false,
  testID = 'switch-row',
}: SwitchRowProps) {
  const theme = useAppTheme();
  return (
    <TouchableRipple
      onPress={() => onChange(!checked)}
      disabled={disabled}
      rippleColor={withAlpha(theme.colors.onSurface, RIPPLE)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={supporting}
      accessibilityState={{ checked, disabled }}
      testID={testID}
      style={{
        minHeight: theme.size.touchMin,
        minWidth: theme.size.touchMin,
        justifyContent: 'center',
      }}
    >
      {/* A view even at opacity 1, so dimming never moves its text (dimmed-wrapper.test.tsx). */}
      <View
        collapsable={false}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['4'],
          paddingVertical: theme.space['2'],
          opacity: disabled ? DISABLED : 1,
        }}
      >
        <View style={{ flex: 1, gap: theme.space['1'] }}>
          <AppText role="body" style={{ color: theme.colors.onSurface }}>
            {label}
          </AppText>
          {supporting === undefined ? null : (
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {supporting}
            </AppText>
          )}
        </View>
        <View {...hiddenFromAccessibility} pointerEvents="none">
          <Switch value={checked} disabled={disabled} />
        </View>
      </View>
    </TouchableRipple>
  );
}
