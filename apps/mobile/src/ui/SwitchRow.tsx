// SwitchRow (05 M16 "Every week", S0-101; 07 §5.7): a whole-row press target with a label, an optional supporting
// line under it and a switch at the end, read as one switch (on or off) named by its label, as ToggleChip is
// read as one checkbox. The switch is skipped by
// the screen reader, so the row alone is the control; its target is 48 dp. Disabled, the content shows at 38 %
// (07 §3.8) and a press does nothing. On Android the switch is drawn here, on iOS it is the native one. The supporting line is a visible sentence, read after the name.
import { Platform, View } from 'react-native';
import { Switch, TouchableRipple } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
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

// Material 3's switch, as the M16 board draws it (issue 1418, publish-pin-5): Paper's Switch is Android's
// old one. A 52 × 32 track with a 2 dp edge; the thumb is 24 with a check when on and 16 when off.
function MaterialSwitch({ checked }: { checked: boolean }) {
  const theme = useAppTheme();
  const thumb = checked ? 24 : 16;
  return (
    <View
      testID="switch-track"
      style={{
        width: 52,
        height: 32,
        borderWidth: 2,
        borderRadius: theme.radius.full,
        borderColor: checked ? theme.colors.primary : theme.colors.outline,
        backgroundColor: checked ? theme.colors.primary : theme.colors.surfaceVariant,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: checked ? 'flex-end' : 'flex-start',
        // The thumb's centre is 16 dp from its end of the track, on or off.
        paddingHorizontal: (28 - thumb) / 2,
      }}
    >
      <View
        testID="switch-thumb"
        style={{
          width: thumb,
          height: thumb,
          borderRadius: theme.radius.full,
          backgroundColor: checked ? theme.colors.onPrimary : theme.colors.outline,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <AppIcon name="accept" size="sm" color="primary" /> : null}
      </View>
    </View>
  );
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
          {Platform.OS === 'ios' ? (
            <Switch value={checked} disabled={disabled} />
          ) : (
            <MaterialSwitch checked={checked} />
          )}
        </View>
      </View>
    </TouchableRipple>
  );
}
