// The Android top bar of the four tab screens (07 §5.12, S0-62; the M12 to M15 boards): Material's 112 dp medium
// bar, the action (the bell) alone on a 64 dp row and the large title under it. Below the safe area's top, which
// is 0 under the environment ribbon, so the status bar is never counted twice.
import { type ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../theme/theme';
import { AppText } from '../../ui';

export function LargeTitleBar({ title, action }: { title: string; action?: ReactNode }) {
  const theme = useAppTheme();
  const { top } = useSafeAreaInsets();
  return (
    <View
      testID="large-title-bar"
      style={{ paddingTop: top, backgroundColor: theme.colors.surface }}
    >
      <View
        testID="large-title-actions"
        style={{
          minHeight: 64,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'flex-end',
          paddingEnd: theme.space['1'],
        }}
      >
        {action}
      </View>
      <View testID="large-title-row" style={{ minHeight: 48, paddingHorizontal: theme.space['4'] }}>
        <AppText role="screenTitleLarge" style={{ color: theme.colors.primary }}>
          {title}
        </AppText>
      </View>
    </View>
  );
}
