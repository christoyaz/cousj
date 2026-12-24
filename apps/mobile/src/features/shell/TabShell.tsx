// A tab screen's shell (B25): its title for the tab's stack, and 07 §5.11's empty line where the screen has
// one (Chats: 05 M14, S0-119), and its actions once the screens they open exist (a dead link is not allowed,
// 07 §5.11): My trips' Find a ride and Offer a ride (B28, with B30's M22).
// As the M12 and M14 boards draw it, the empty state sits high, 60 dp under the title bar (48 + 12), not
// centred, on the board's page colour: the grey `background` (Trips, Requests) or the white `surface`
// (Chats, Profile). The scroll view is what lets iOS's large title collapse. Test IDs follow 05 §4.8.
import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';
import { EmptyState, type StateAction, type TabIcon } from '../../ui';
import { useAppTheme } from '../../theme/theme';
import { OfflineNotice } from '../connection';
import { useConnection } from '../../lib/connection';

export interface TabShellProps {
  /** The screen's name in 05 §4.8's test IDs: `trips`, `trips.empty`. */
  screen: string;
  title: string;
  /** The page colour the screen's board draws. */
  page: 'background' | 'surface';
  /** The empty line, already translated, with the tab's glyph in its tile, and its actions if any. */
  empty?: { icon: TabIcon; text: string; primary?: StateAction; secondary?: StateAction };
}

export function TabShell({ screen, title, page, empty }: TabShellProps) {
  const theme = useAppTheme();
  // Offline, the strip takes the place of the gap under the title (S0-70: at the top of the content).
  const { offline } = useConnection();
  return (
    <>
      <Stack.Screen options={{ title }} />
      <ScrollView
        testID={screen}
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: theme.colors[page] }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: offline ? 0 : theme.space['9'] + theme.space['3'],
          paddingHorizontal: theme.space['4'],
          paddingBottom: theme.space['4'],
        }}
      >
        <OfflineNotice />
        {empty === undefined ? null : (
          <EmptyState
            icon={empty.icon}
            text={empty.text}
            testID={`${screen}.empty`}
            {...(empty.primary === undefined
              ? { primary: undefined }
              : { primary: empty.primary, secondary: empty.secondary })}
          />
        )}
      </ScrollView>
    </>
  );
}
