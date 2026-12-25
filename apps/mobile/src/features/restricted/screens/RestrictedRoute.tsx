// M09's route (05 §5 M09, §3.2 `restricted.tsx`): what the route file re-exports. It reads the account state
// (queries.ts) and gives the pure RestrictedScreen its state and its four actions. While the read runs, the
// loading placeholder (05 §4.1 S-LOAD); a failed read, the error state with Try again and Get help, which
// opens M67 (S-ERR, 05 §4.1 as amended; B26). A running suspension or a ban shows M09; `active` (the suspension
// ended) goes back to the index, where the boot flow decides. The reason code stays undefined until B40
// brings it (05 M09, as built). The rows open 05 §3.2's paths: /privacy/export (M60), /privacy/delete (M61)
// and /help (M67); the first two land on M68 until B43 builds them. Sign out is 05 §6.1's step 3, the local
// sign-out (queries.ts's signOutHere), then the index; B08b's signOut takes its place when it merges.
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { ErrorState, Skeleton } from '../../../ui';
import { signOutHere, useAccountState } from '../queries';
import { RestrictedScreen } from './RestrictedScreen';

/** The placeholder rows while the account state loads: the page's three rows. */
const SKELETON_ROWS = 3;

/**
 * The reference errors.unknown shows: the time the page opened, in base 36, so a retry that fails again shows
 * the same one. It is recorded nowhere until the fetch wrapper carries a request id (05 §4.4), which replaces it.
 */
const errorRef = () => Date.now().toString(36).toUpperCase();

export function RestrictedRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const { read, retry } = useAccountState();
  const [ref] = useState(errorRef);
  const ended = read.kind === 'data' && read.data.status === 'active';

  useEffect(() => {
    if (ended) router.replace('/');
  }, [ended, router]);

  if (read.kind === 'data' && read.data.status !== 'active') {
    const actions = {
      onDownloadData: () => router.push('/privacy/export'),
      onDeleteAccount: () => router.push('/privacy/delete'),
      onHelp: () => router.push('/help'),
      onSignOut: () => {
        void signOutHere().then(() => router.replace('/'));
      },
    };
    const { status, suspendedUntil, reasonCode } = read.data;
    // The server sets `suspended_until` whenever it answers `suspended` (02 profile_private_suspension_chk).
    return status === 'suspended' && suspendedUntil !== null ? (
      <RestrictedScreen
        status="suspended"
        suspendedUntil={suspendedUntil}
        reasonCode={reasonCode}
        {...actions}
      />
    ) : (
      <RestrictedScreen status="banned" reasonCode={reasonCode} {...actions} />
    );
  }
  const page = {
    flex: 1,
    backgroundColor: theme.colors.surface,
    paddingTop: top + theme.space['6'],
    paddingBottom: bottom + theme.space['4'],
    paddingHorizontal: theme.space['6'],
  };
  if (read.kind === 'error') {
    const message = errorText(read.error, ref);
    return (
      <View testID="restricted.route" style={page}>
        <ErrorState
          text={t(message.key, message.params)}
          onRetry={retry}
          retrying={read.retrying}
          onHelp={() => router.push('/help')}
          testID="restricted.error"
        />
      </View>
    );
  }
  return (
    <View testID="restricted.route" style={page}>
      <Skeleton
        screen={t('restricted.loading.screen')}
        rows={SKELETON_ROWS}
        testID="restricted.skeleton"
      />
    </View>
  );
}
