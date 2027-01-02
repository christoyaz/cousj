// The stack of a tab with a top bar, Trips, Requests, Chats and Profile (05 §3.3, S0-62): the native
// stack, so its pages keep the bar under the tab. On iOS it gives Apple's Large Title, which collapses
// into the inline title on scroll, in the label colour. On Android the bar is ours (LargeTitleBar), 112 dp
// with the action on its own row; it does not collapse on scroll yet (07 §5.12, D4). It has no back button: each
// tab stack holds its tab screen only.
import { Stack } from 'expo-router';
import { Platform } from 'react-native';
import { useAppTheme } from '../../theme/theme';
import { LargeTitleBar } from './LargeTitleBar';

export function TabStack() {
  const theme = useAppTheme();
  const ios = Platform.OS === 'ios';
  return (
    <Stack
      screenOptions={{
        ...(ios
          ? {
              headerLargeTitleEnabled: true,
              headerLargeTitleStyle: { color: theme.colors.onSurface },
              headerTitleStyle: { color: theme.colors.onSurface },
            }
          : {
              // A screen with an action brings its own through tabHeader.
              header: ({ options }) => <LargeTitleBar title={options.title ?? ''} />,
            }),
        contentStyle: { backgroundColor: theme.colors.background },
      }}
    />
  );
}
