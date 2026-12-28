// SheetHandle: the grabber of a modal sheet, 32 x 4 in the middle of a 48 dp row, as the boards draw it
// (S6-Post). Drawn only: a modal sheet has one height, so there is nothing to adjust or to read.
import { View } from 'react-native';
import { useAppTheme } from '../theme/theme';
import { hiddenFromAccessibility } from './state';

export function SheetHandle({ testID }: { testID?: string }) {
  const theme = useAppTheme();
  return (
    <View
      testID={testID}
      style={{ height: 48, alignItems: 'center', justifyContent: 'center' }}
      {...hiddenFromAccessibility}
    >
      <View
        testID={testID === undefined ? undefined : `${testID}-grabber`}
        style={{
          width: 32,
          height: 4,
          borderRadius: theme.radius.full,
          backgroundColor: theme.colors.onSurfaceVariant,
        }}
      />
    </View>
  );
}
