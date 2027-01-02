// Home's bell (05 M11 header row, S0-62: a white round 48 dp button at the top end with its unread count in the
// red badge, never straight on the map). It opens the inbox (M43); named "Notifications", or "Notifications,
// 3 unread" when the count is above 0 (the badge itself is read with the button, 07 §5.7). BellButton is the
// button alone, which the Trips header holds too (05 §3.3), there with no surface of its own.
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, CountBadge } from '../../../ui';

export interface HomeBellProps {
  count: number;
  onOpen: () => void;
}

export function BellButton({
  count,
  onOpen,
  floating = false,
}: HomeBellProps & { floating?: boolean }) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const inset = floating ? 0 : theme.space['2'];
  return (
    <View>
      <AppIconButton
        icon="inbox"
        floating={floating}
        color={floating ? undefined : 'onSurface'}
        testID="home.bell"
        accessibilityLabel={
          count > 0 ? t('home.bell.unread.a11y', { count }) : t('notifications.title')
        }
        onPress={onOpen}
      />
      {count > 0 ? (
        // The white circle carries the count on its corner; a bare bell on its own shoulder, 8 dp in and down.
        <View
          pointerEvents="none"
          testID="home.bell.badge-place"
          style={{ position: 'absolute', top: inset, end: inset }}
        >
          <CountBadge count={count} testID="home.bell.badge" />
        </View>
      ) : null}
    </View>
  );
}

export function HomeBell(props: HomeBellProps) {
  const theme = useAppTheme();
  const { top } = useSafeAreaInsets();
  return (
    <View
      style={{
        position: 'absolute',
        top: top + theme.space['2'],
        end: theme.space['4'],
      }}
    >
      <BellButton {...props} floating />
    </View>
  );
}
