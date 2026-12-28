// The stack of a tab with a top bar, Trips, Requests, Chats and Profile (05 §3.3, S0-62): the native
// stack, so its pages keep the bar under the tab. On iOS it gives Apple's Large Title, which collapses
// into the inline title on scroll, in the label colour. On Android it is the native small bar, white with
// a navy title, until AppTopBar brings Material's 112 dp medium bar and its collapse (07 §5.12, D4).
import { Stack } from 'expo-router';
import { Platform } from 'react-native';
import { useAppTheme } from '../../theme/theme';
import { AppText } from '../../ui';

export function TabStack() {
  const theme = useAppTheme();
  const ios = Platform.OS === 'ios';
  return (
    <Stack
      screenOptions={{
        headerLargeTitleEnabled: true,
        headerLargeTitleStyle: { color: theme.colors.onSurface },
        // Android's stopgap until AppTopBar: Material's 24 sp regular title on a flat bar (07 §5.12).
        ...(ios
          ? { headerTitleStyle: { color: theme.colors.onSurface } }
          : {
              headerTitleStyle: { color: theme.colors.primary },
              // Our own text: the phone drew the toolbar's title in medium whatever its style said.
              headerTitle: ({ children }: { children: string }) => (
                <AppText role="screenTitleLarge" style={{ color: theme.colors.primary }}>
                  {children}
                </AppText>
              ),
              headerShadowVisible: false,
              headerStyle: { backgroundColor: theme.colors.surface },
            }),
        contentStyle: { backgroundColor: theme.colors.background },
      }}
    />
  );
}
