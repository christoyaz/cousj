// IconToggle (05 M48 as amended by S0-131; B75): a round icon tile with its label under it, on or off, read as a
// checkbox. Filled with the primary colour when on. Our composite on Paper's TouchableRipple.
import type { AppIconName } from '@cousj/design-tokens/icons';
import { View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';

export interface IconToggleProps {
  icon: AppIconName;
  label: string;
  checked: boolean;
  onPress: () => void;
  disabled?: boolean;
}

export function IconToggle({ icon, label, checked, onPress, disabled = false }: IconToggleProps) {
  const theme = useAppTheme();
  return (
    <TouchableRipple
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      style={{ minWidth: theme.size.touchMin, alignItems: 'center' }}
    >
      <View style={{ alignItems: 'center', gap: theme.space['1'] }}>
        <View
          style={{
            width: theme.size.avatarLg,
            height: theme.size.avatarLg,
            borderRadius: theme.radius.full,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: checked ? theme.colors.primary : theme.colors.surfaceVariant,
          }}
        >
          <AppIcon name={icon} color={checked ? 'onPrimary' : 'onSurfaceVariant'} />
        </View>
        <AppText role="caption">{label}</AppText>
      </View>
    </TouchableRipple>
  );
}
