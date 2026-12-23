// The Requests tab (M13) as its route shows it (05 §2: a route file only re-exports a screen): the tab's
// large title for its stack, and the pure RequestsScreen fed by useRideRequests (B33, Z2). A card will open its
// request (M29, `/request/<id>`, B33 Z3); Withdraw on a request I sent takes it back and reads the boxes again. With
// no rows, M13's empty state shows with no Find a ride: M22 has no link from here until B30 gives the action
// with its navigation test (05 M13, 07 §5.11 as amended Sat 28 Nov 2026); no card's action can be pressed then.
// "Remove my request" on my ride request asks first (S0-99); the screen behind is hidden from the reader then.
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AppSnackbar, ConfirmSheet } from '../../../ui';
import { hiddenFromAccessibility } from '../../../ui/state';
import { useWithdrawRequest } from '../../trip';
import { useRideRequests } from '../requests-queries';
import { useRemoveRideRequest } from '../useRemoveRideRequest';
import { RequestsScreen } from './RequestsScreen';

export function RequestsTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const { state, refetch } = useRideRequests();
  const { submitting, withdraw } = useWithdrawRequest();
  const [withdrawing, setWithdrawing] = useState<string | undefined>(undefined);
  const removal = useRemoveRideRequest();
  /** The ride request the sheet asks about; null when it is closed. */
  const [asking, setAsking] = useState<string | null>(null);
  const [notice, setNotice] = useState<'removed' | 'failed' | null>(null);
  const confirmRemove = () => {
    if (asking === null) return;
    void removal.remove(asking).then((result) => {
      if (result === null) return;
      setAsking(null);
      if (result !== 'gone') setNotice(result);
      refetch();
    });
  };
  return (
    <>
      <Stack.Screen options={{ title: t('requests.title') }} />
      <View style={{ flex: 1 }} {...(asking === null ? {} : hiddenFromAccessibility)}>
        <RequestsScreen
          state={state}
          busyId={submitting ? withdrawing : removal.submitting ? (asking ?? undefined) : undefined}
          onOpen={(id) => router.push(`/request/${id}`)}
          onWithdraw={(id) => {
            // A press while a withdraw runs sends nothing, so the busy mark stays on the card that is running.
            if (submitting) return;
            setWithdrawing(id);
            // Whatever the answer (taken back, already expired or gone), the boxes are read again for the truth.
            void withdraw(id).then((answer) => {
              if (answer !== null) refetch();
            });
          }}
          onRemoveRideRequest={(id) => {
            setNotice(null);
            setAsking(id);
          }}
          onRetry={refetch}
          onHelp={() => router.push('/help')}
        />
      </View>
      <ConfirmSheet
        visible={asking !== null}
        title={t('requests.remove.title')}
        body={t('requests.remove.body')}
        confirm={{
          label: t('requests.remove.confirm'),
          onPress: confirmRemove,
          destructive: true,
          busy: removal.submitting,
        }}
        cancelLabel={t('common.cancel')}
        onCancel={() => setAsking(null)}
        testID="requests.remove"
      />
      <AppSnackbar
        visible={notice !== null}
        message={notice === 'failed' ? t('requests.remove.failed') : t('requests.remove.done')}
        onDismiss={() => setNotice(null)}
        testID="requests.remove.notice"
      />
    </>
  );
}
