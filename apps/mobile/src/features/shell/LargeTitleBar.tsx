// The Android top bar of the four tab screens (07 §5.12, S0-62; the M12 to M15 boards): Material's 112 dp medium
// bar, the action (the bell) alone on a 64 dp row and the large title under it. Below the safe area's top, which
// is 0 under the environment ribbon, so the status bar is never counted twice, and clear of the side insets
// (a cutout or the navigation bar in landscape), as the native bar was. `hidden` takes it from the screen
// reader while the screen's own sheet is open.
import { type ReactNode } from 'react';
import { I18nManager, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../theme/theme';
import { AppText } from '../../ui';
import { hiddenFromAccessibility } from '../../ui/state';

export function LargeTitleBar({
  title,
  action,
  hidden = false,
}: {
  title: string;
  action?: ReactNode;
  hidden?: boolean;
}) {
  const theme = useAppTheme();
  const { top, left, right } = useSafeAreaInsets();
  // The insets are physical sides; styles are logical.
  const [start, end] = I18nManager.isRTL ? [right, left] : [left, right];
  return (
    <View
      testID="large-title-bar"
      style={{
        paddingTop: top,
        paddingStart: start,
        paddingEnd: end,
        backgroundColor: theme.colors.surface,
      }}
      {...(hidden ? hiddenFromAccessibility : {})}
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
