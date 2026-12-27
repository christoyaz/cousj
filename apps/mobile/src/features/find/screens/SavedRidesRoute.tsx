// M69's route (05 §3.2 `(app)/saved-searches`; B91): a card with its own bar, SavedRidesScreen fed by
// useSavedRides and the active campuses' short names (a closed campus's ride stays listed), Get help to M67, and a
// snackbar when a delete failed.
import { tk } from '@cousj/i18n';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar } from '../../../ui';
import { OfflineNotice } from '../../connection/OfflineNotice';
import { useActiveCampuses } from '../../campuses';
import { ListPageFrame } from '../../safety';
import { savedRideLines } from '../saved-ride-text';
import { useSavedRides } from '../useSavedRides';
import { SavedRidesScreen, type SavedRidesScreenState } from './SavedRidesScreen';

export function SavedRidesRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const saved = useSavedRides();
  const { query: campuses, retry: retryCampuses } = useActiveCampuses();
  // Counts the failures, so each one is a new snackbar; 0 when none is shown.
  const [failure, setFailure] = useState({ n: 0, shown: false });

  let state: SavedRidesScreenState;
  if (saved.state.status === 'error' || campuses.status === 'error') {
    state = {
      status: 'error',
      retrying:
        (saved.state.status === 'error' && saved.state.retrying) ||
        (campuses.status === 'error' && campuses.retrying),
    };
  } else if (saved.state.status === 'loading' || campuses.status === 'loading') {
    state = { status: 'loading' };
  } else {
    const names = new Map(campuses.campuses.map((campus) => [campus.id, campus.short_name]));
    state = {
      status: 'ready',
      rides: saved.state.rides.map((ride) => ({
        id: ride.id,
        ...savedRideLines(ride, names.get(ride.campusId) ?? t(tk('find.saved.closedCampus')), t),
      })),
    };
  }

  return (
    <ListPageFrame
      title={t('find.saved.title')}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      testID="saved-rides-page"
    >
      <View style={{ flex: 1 }}>
        <OfflineNotice loaded={state.status === 'ready'} />
        <SavedRidesScreen
          state={state}
          deletingIds={saved.deletingIds}
          onDelete={(id) => {
            setFailure((last) => ({ n: last.n, shown: false }));
            void saved.remove(id).then((outcome) => {
              if (outcome === 'failed') setFailure((last) => ({ n: last.n + 1, shown: true }));
            });
          }}
          onRetry={() => {
            if (saved.state.status === 'error') saved.retry();
            if (campuses.status === 'error') retryCampuses();
          }}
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
            key={failure.n}
            visible={failure.shown}
            message={t('find.saved.delete.error')}
            onDismiss={() => setFailure((last) => ({ n: last.n, shown: false }))}
            testID="saved-rides.delete-failed"
          />
        </View>
      </View>
    </ListPageFrame>
  );
}
