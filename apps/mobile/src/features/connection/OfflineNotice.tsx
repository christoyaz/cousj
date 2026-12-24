// S-OFF's strip on a screen (05 §4.1; S0-70): nothing while online; offline, OfflineBanner under the title
// with the time data last came from the server. Home's card drops the bottom line (S0-88).
import { View } from 'react-native';
import { useConnection } from '../../lib/connection';
import { formatTime } from '../../lib/time';
import { useAppTheme } from '../../theme/theme';
import { OfflineBanner } from '../../ui';

/** `loaded={false}` where the screen shows nothing from the server (loading, or a failed read): no time then. */
export function OfflineNotice({ line, loaded = true }: { line?: boolean; loaded?: boolean }) {
  const theme = useAppTheme();
  const { offline, lastLoadedAt } = useConnection();
  if (!offline) return null;
  return (
    <View style={{ alignSelf: 'stretch', padding: theme.space['2'] }}>
      <OfflineBanner
        updated={
          !loaded || lastLoadedAt === undefined ? undefined : formatTime(new Date(lastLoadedAt))
        }
        line={line}
      />
    </View>
  );
}
