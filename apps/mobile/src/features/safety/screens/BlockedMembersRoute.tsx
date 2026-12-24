// M63b's route (05 M63b, §3.2 `(app)/profile/blocked`; B39): what Profile's "Blocked members" row opens. A card with
// its own bar (ListPageFrame), BlockedMembersScreen fed by useBlockedMembers, Get help to M67, and a snackbar for how
// an Unblock ended: "<name> is unblocked." (the row is gone) or "Couldn't unblock <name>. Try again." (the row stays).
// Unblocking restores nothing, so nothing here promises it (03 `unblock_user`).
import { tk } from '@cousj/i18n';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar } from '../../../ui';
import { OfflineNotice } from '../../connection/OfflineNotice';
import { ListPageFrame } from '../components/ListPageFrame';
import { useBlockedMembers, type UnblockOutcome } from '../useBlockedMembers';
import { BlockedMembersScreen } from './BlockedMembersScreen';

/** How the last Unblock ended, with the name it was for; `n` counts the results, so each one is a new snackbar. */
interface Ended {
  n: number;
  outcome: UnblockOutcome;
  name: string;
}

export function BlockedMembersRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const blocked = useBlockedMembers();
  const [ended, setEnded] = useState<Ended | null>(null);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const onUnblock = (id: string) => {
    const member =
      blocked.state.status === 'ready'
        ? blocked.state.members.find((candidate) => candidate.id === id)
        : undefined;
    if (member === undefined) return;
    // A new tap starts a new line: the last one goes, so the next result is announced and gets its time.
    setEnded(null);
    void blocked.unblock(id).then((outcome) => {
      if (outcome !== null)
        setEnded((last) => ({ n: (last?.n ?? 0) + 1, outcome, name: member.fullName }));
    });
  };
  return (
    <ListPageFrame title={t('profile.row.blocked')} onBack={goBack} testID="profile-blocked">
      <View style={{ flex: 1 }}>
        <OfflineNotice loaded={blocked.state.status === 'ready'} />
        <BlockedMembersScreen
          state={blocked.state}
          unblockingIds={blocked.unblockingIds}
          onUnblock={onUnblock}
          onRetry={blocked.retry}
          onHelp={() => router.push('/help')}
        />
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            top: theme.space['0'],
            start: theme.space['0'],
            end: theme.space['0'],
            bottom: theme.space['4'],
          }}
        >
          <AppSnackbar
            key={ended?.n ?? 0}
            visible={ended !== null}
            message={
              ended === null
                ? ''
                : t(
                    ended.outcome === 'unblocked'
                      ? tk('profile.blocked.unblocked')
                      : tk('profile.blocked.unblock.error'),
                    { name: ended.name },
                  )
            }
            onDismiss={() => setEnded(null)}
            testID="profile-blocked-ended"
          />
        </View>
      </View>
    </ListPageFrame>
  );
}
