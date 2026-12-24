// StarPicker (05 M48; B75): one to five stars, read as a group of radios ("3 stars"), each a 48 dp target. Stars up to
// the chosen one are filled, the rest outlined. Our composite on Paper's TouchableRipple.
import { View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';

const STARS = [1, 2, 3, 4, 5] as const;

export interface StarPickerProps {
  /** 0 for none yet. */
  value: number;
  onChange: (stars: number) => void;
  /** The group's name and each star's, translated. */
  label: string;
  starLabel: (stars: number) => string;
  disabled?: boolean;
}

export function StarPicker({
  value,
  onChange,
  label,
  starLabel,
  disabled = false,
}: StarPickerProps) {
  const theme = useAppTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ flexDirection: 'row', justifyContent: 'center' }}
    >
      {STARS.map((n) => (
        <TouchableRipple
          key={n}
          borderless
          onPress={() => onChange(n)}
          disabled={disabled}
          accessibilityRole="radio"
          accessibilityLabel={starLabel(n)}
          accessibilityState={{ checked: value === n, disabled }}
          style={{
            width: theme.size.touchMin,
            height: theme.size.touchMin,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: theme.radius.full,
          }}
        >
          <AppIcon
            name={n <= value ? 'rating.on' : 'rating.off'}
            size="lg"
            color={n <= value ? 'primary' : 'outline'}
          />
        </TouchableRipple>
      ))}
    </View>
  );
}
