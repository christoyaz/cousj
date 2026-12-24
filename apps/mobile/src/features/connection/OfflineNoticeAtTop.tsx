// S-OFF's strip on a page with no bar of its own (05 §4.1): it starts below the status bar. The inset is read
// only while offline, inside the part that draws.
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useConnection } from '../../lib/connection';
import { OfflineNotice } from './OfflineNotice';

function BelowStatusBar({ loaded }: { loaded?: boolean }) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={{ alignSelf: 'stretch', paddingTop: top }}>
      <OfflineNotice loaded={loaded} />
    </View>
  );
}

export function OfflineNoticeAtTop({ loaded }: { loaded?: boolean }) {
  const { offline } = useConnection();
  return offline ? <BelowStatusBar loaded={loaded} /> : null;
}
