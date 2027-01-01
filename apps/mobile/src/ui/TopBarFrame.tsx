// TopBarFrame: the row of a small top bar below the status bar, as the flow pages draw it by hand (07 §5.12;
// 07's `AppTopBar` is not built yet). On Android, Material's small bar: 64 dp, 4 dp before the back button and
// between it and the title. On the iPhone, a 48 dp row at the gutter. The page gives the back button, the
// title and what stands at the end.
import { tokens } from '@cousj/design-tokens';
import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme/theme';

/**
 * The Android bar's height, status bar included, for a page that draws its own row (its sides and gaps are
 * already the bar's). Nothing on the iPhone.
 */
export function useSmallBarMinHeight(): number | undefined {
  const { top } = useSafeAreaInsets();
  return Platform.OS === 'ios' ? undefined : top + tokens.layout.topBarSmall;
}

export function TopBarFrame({
  children,
  filled = false,
  testID,
}: {
  children: ReactNode;
  /** A surface behind the bar, where the page scrolls or lies under it. */
  filled?: boolean;
  testID?: string;
}) {
  const theme = useAppTheme();
  const { top } = useSafeAreaInsets();
  const ios = Platform.OS === 'ios';
  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[ios ? '2' : '1'],
        paddingTop: top,
        paddingStart: ios ? tokens.layout.gutter : theme.space['1'],
        paddingEnd: tokens.layout.gutter,
        minHeight: top + (ios ? theme.size.touchMin : tokens.layout.topBarSmall),
        backgroundColor: filled ? theme.colors.surface : undefined,
      }}
    >
      {children}
    </View>
  );
}
