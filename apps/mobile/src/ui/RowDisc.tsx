// RowDisc: the 36 dp disc with a 24 dp glyph that leads an action's row in a sheet (M17, M26): grey, or the error
// tint for a red row. Beside the row's own words, so the screen reader skips it.
import type { AppIconName } from '@cousj/design-tokens/icons';
import { View } from 'react-native';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { hiddenFromAccessibility } from './state';

export interface RowDiscProps {
  icon: AppIconName;
  /** The disc of a row in the error colour (Cancel my seat). */
  danger?: boolean;
  testID?: string;
}

export function RowDisc({ icon, danger = false, testID = 'row-disc' }: RowDiscProps) {
  const theme = useAppTheme();
  const size = theme.space['7'] + theme.space['1']; // 36 dp
  return (
    <View
      {...hiddenFromAccessibility}
      testID={testID}
      style={{
        width: size,
        height: size,
        borderRadius: theme.radius.full,
        backgroundColor: danger ? theme.colors.errorContainer : theme.colors.surfaceVariant,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppIcon name={icon} color={danger ? 'error' : 'onSurface'} />
    </View>
  );
}
