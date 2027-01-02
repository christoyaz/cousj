// The Profile tab as its route shows it (05 §2: a route file only re-exports a screen): M15 wired to the
// member's own profile (queries.ts's useMyProfile) under B25's large title. While the read runs, S-LOAD's
// placeholder in M15's form (05 §4.1: the round avatar, the name, Edit profile, one-line rows); a failed read
// is S-ERR with Try again (no Get help until M67 exists). Edit profile and the rows push 05 §3.2's paths; the
// ones B43 and the settings steps have not built yet land on M68. Sign out asks first (Q85; 07 ConfirmSheet,
// the screen behind hidden from the screen reader while it is open, a11y annotations P9), then signs out on
// this phone only, 05 §6.1's step 3 (restricted's signOutHere; B08b's six steps replace it when they merge),
// and goes to the index, where the boot gate sends a signed-out member to sign-in. The push token's removal
// (05 M15 "Accept") comes with the notifications step. The member's e-mail is read with the profile but never
// shown here.
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { ConfirmSheet, ErrorState, Skeleton } from '../../../ui';
import { useImpactRow } from '../../impact';
import { BellButton, useHomeBell } from '../../home';
import { signOutHere } from '../../restricted';
import { useMyVehicles } from '../../vehicles';
import { useWalletRow } from '../../wallet';
// From its own file, not the ratings index.
import { useRatingSummary } from '../../ratings/useRatingSummary';
import { useMyProfile } from '../queries';
import { ProfileScreen, type ProfileDestination } from './ProfileScreen';
import { OfflineNotice } from '../../connection';

/** The reference errors.unknown shows: this screen's id, until a request id exists (05 §4.4). */
const REF = 'M15';

/** One-line placeholder rows after the header: the six rows of M15's two groups. */
const SKELETON_ROWS = 6;

/** Where each row goes (05 §3.2). */
const PATHS: Record<ProfileDestination, string> = {
  editProfile: '/profile/edit',
  ratings: '/profile/ratings',
  impact: '/profile/impact',
  wallet: '/wallet',
  privacyCentre: '/privacy',
  blockedMembers: '/profile/blocked',
  myReports: '/profile/reports',
  myCars: '/profile/vehicles',
  settings: '/settings',
  help: '/help',
  charter: '/legal/charter',
};

export function ProfileTab() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const profile = useMyProfile();
  const impact = useImpactRow();
  const unread = useHomeBell();
  const wallet = useWalletRow();
  const { state } = profile;
  const cars = useMyVehicles();
  const summary = useRatingSummary().query;
  const ratings = summary.status === 'ready' && summary.summary.on;
  const [asking, setAsking] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  // One page per tap: a second tap before this tab is focused again opens nothing.
  const leaving = useRef(false);
  const { refresh } = profile;
  // Read again when stale, on return to the tab or to the app: Verified is earned while the app is open.
  useFocusEffect(
    useCallback(() => {
      leaving.current = false;
      refresh?.();
      const returned = AppState.addEventListener('change', (next) => {
        if (next === 'active') refresh?.();
      });
      return () => returned.remove();
    }, [refresh]),
  );

  const onSignOut = () => {
    setSigningOut(true);
    void signOutHere().then(() => {
      setSigningOut(false);
      setAsking(false);
      router.replace('/');
    });
  };

  let body;
  if (state.kind === 'ready') {
    const { profile: mine } = state;
    body = (
      <ProfileScreen
        fullName={`${mine.firstName} ${mine.lastName}`}
        verified={mine.verified}
        faculty={mine.faculty === null ? null : mine.faculty.name}
        onOpen={(destination) => {
          if (leaving.current) return;
          leaving.current = true;
          router.push(PATHS[destination]);
        }}
        onSignOut={() => setAsking(true)}
        showCars={cars.state.status === 'ready'}
        ratings={ratings}
        impact={impact ?? undefined}
        wallet={wallet ?? undefined}
      />
    );
  } else {
    const message = state.kind === 'error' ? errorText(state.error, REF) : null;
    body = (
      <ScrollView
        testID="profile"
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: theme.colors.surface }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: theme.space['4'],
          paddingBottom: theme.space['4'],
        }}
      >
        <OfflineNotice loaded={false} />
        {state.kind === 'error' && message !== null ? (
          <ErrorState
            text={t(message.key, message.params)}
            onRetry={() => profile.retry()}
            onHelp={() => router.push('/help')}
            retrying={state.retrying}
            testID="profile-error"
          />
        ) : (
          <Skeleton
            screen={t('profile.title')}
            rows={SKELETON_ROWS}
            layout="profile"
            testID="profile-loading"
          />
        )}
      </ScrollView>
    );
  }
  return (
    <>
      <Stack.Screen
        options={{
          title: t('profile.title'),
          headerRight: () => (
            <BellButton count={unread} onOpen={() => router.push('/notifications')} />
          ),
        }}
      />
      <View
        style={{ flex: 1 }}
        accessibilityElementsHidden={asking}
        importantForAccessibility={asking ? 'no-hide-descendants' : 'auto'}
      >
        {body}
      </View>
      <ConfirmSheet
        visible={asking}
        title={t('profile.signOut.title')}
        body={t('profile.signOut.body')}
        confirm={{
          label: t('common.signOut'),
          icon: 'logout',
          destructive: true,
          busy: signingOut,
          onPress: onSignOut,
        }}
        cancelLabel={t('common.cancel')}
        onCancel={() => setAsking(false)}
        testID="sign-out-sheet"
      />
    </>
  );
}
