// RadioRow: one answer of a single choice (05 M15b's question): a whole-row press target with Paper's radio
// mark at the start, read as one radio (checked or not) named by its label; the mark is skipped by the screen
// reader. 48 dp at least. Disabled, the content shows at 38 % (07 §3.8) and a press does nothing.
import { View } from 'react-native';
import { RadioButton, TouchableRipple } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { AppText } from './AppText';
import { withAlpha } from './colour';
import { DISABLED, RIPPLE, hiddenFromAccessibility } from './state';

export interface RadioRowProps {
  label: string;
  checked: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}

export function RadioRow({
  label,
  checked,
  onPress,
  disabled = false,
  testID = 'radio-row',
}: RadioRowProps) {
  const theme = useAppTheme();
  return (
    <TouchableRipple
      onPress={onPress}
      disabled={disabled}
      rippleColor={withAlpha(theme.colors.onSurface, RIPPLE)}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      testID={testID}
      style={{
        minHeight: theme.size.touchMin,
        minWidth: theme.size.touchMin,
        justifyContent: 'center',
        paddingHorizontal: theme.space['4'],
      }}
    >
      {/* A view even at opacity 1, so dimming never moves its text (dimmed-wrapper.test.tsx). */}
      <View
        collapsable={false}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['3'],
          paddingVertical: theme.space['2'],
          opacity: disabled ? DISABLED : 1,
        }}
      >
        <View {...hiddenFromAccessibility} pointerEvents="none">
          <RadioButton.Android
            value={label}
            status={checked ? 'checked' : 'unchecked'}
            disabled={disabled}
          />
        </View>
        <AppText role="body" style={{ flex: 1, color: theme.colors.onSurface }}>
          {label}
        </AppText>
      </View>
    </TouchableRipple>
  );
}
