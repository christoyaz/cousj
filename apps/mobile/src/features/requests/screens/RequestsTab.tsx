// The Requests tab (M13) as its route shows it (05 §2: a route file only re-exports a screen): the tab's
// large title for its stack, and the pure RequestsScreen fed by useRideRequests (B33, Z2). A card will open its
// request (M29, `/request/<id>`, B33 Z3); Withdraw on a request I sent takes it back and reads the boxes again. Find a
// ride, on the empty screen and under an empty Sent, opens M22 (05 M13). "Remove my request" on my ride request asks
// first (S0-99); the screen behind is hidden from the reader then.
import { tabHeader } from '../../shell';
import { BellButton, useHomeBell } from '../../home';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { quoteInsert } from '@cousj/api-client';
import { useConnection } from '../../../lib/connection';
import { getSupabase } from '../../../lib/supabase';
import { errorText, type AppError } from '../../../lib/errors';
import { AppSnackbar, ConfirmSheet } from '../../../ui';
import { hiddenFromAccessibility } from '../../../ui/state';
import { OfflineReason } from '../../connection';
import { useWithdrawRequest } from '../../trip';
import { useRideRequests } from '../requests-queries';
import { useRemoveRideRequest } from '../useRemoveRideRequest';
import { useRowEffects } from '../use-row-effects';
import { RequestsScreen } from './RequestsScreen';

const quoter = (id: string, signal: AbortSignal) => quoteInsert(getSupabase(), id, signal);

const NONE: readonly never[] = [];
const REF = 'M13';

export function RequestsTab() {
  const { t } = useTranslation();
  const unread = useHomeBell();
  const router = useRouter();
  const { state, refetch } = useRideRequests();
  const { submitting, withdraw } = useWithdrawRequest();
  const [withdrawing, setWithdrawing] = useState<string | undefined>(undefined);
  const [refusal, setRefusal] = useState<AppError | null>(null);
  const failure = refusal === null ? null : errorText(refusal, REF);
  const removal = useRemoveRideRequest();
  const { offline } = useConnection();
  /** The ride request the sheet asks about; null when it is closed. */
  const [asking, setAsking] = useState<string | null>(null);
  const [notice, setNotice] = useState<'removed' | 'failed' | null>(null);
  // The words stay while the snackbar closes, so a failure never turns into "removed" as it goes.
  const [said, setSaid] = useState<'removed' | 'failed'>('removed');
  const confirmRemove = () => {
    if (asking === null) return;
    void removal.remove(asking).then((result) => {
      if (result === null) return;
      setAsking(null);
      if (result !== 'gone') {
        setSaid(result);
        setNotice(result);
      }
      refetch();
    });
  };
  const toAnswer = useRowEffects(state.status === 'ready' ? state.toAnswer : NONE, quoter);
  return (
    <>
      <Stack.Screen
        options={tabHeader(
          t('requests.title'),
          () => (
            <BellButton count={unread} onOpen={() => router.push('/notifications')} />
          ),
          asking !== null,
        )}
      />
      <View style={{ flex: 1 }} {...(asking === null ? {} : hiddenFromAccessibility)}>
        <RequestsScreen
          state={state.status === 'ready' ? { ...state, toAnswer } : state}
          busyId={submitting ? withdrawing : removal.submitting ? (asking ?? undefined) : undefined}
          onOpen={(id) => router.push(`/request/${id}`)}
          onWithdraw={(id) => {
            // A press while a withdraw runs sends nothing, so the busy mark stays on the card that is running.
            if (submitting) return;
            setWithdrawing(id);
            setNotice(null);
            setRefusal(null);
            // Whatever the answer (taken back, already expired or gone), the boxes are read again for the truth.
            void withdraw(id).then((answer) => {
              if (answer === null) return;
              if (!answer.ok) setRefusal(answer.error);
              refetch();
            });
          }}
          onRemoveRideRequest={(id) => {
            setNotice(null);
            setRefusal(null);
            setAsking(id);
          }}
          onFindRide={() => router.push('/find')}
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
          disabled: offline,
        }}
        content={<OfflineReason />}
        cancelLabel={t('common.cancel')}
        onCancel={() => setAsking(null)}
        testID="requests.remove"
      />
      <AppSnackbar
        visible={notice !== null}
        message={said === 'failed' ? t('requests.remove.failed') : t('requests.remove.done')}
        onDismiss={() => setNotice(null)}
        testID="requests.remove.notice"
      />
      <AppSnackbar
        visible={failure !== null}
        message={failure === null ? '' : t(failure.key, failure.params)}
        onDismiss={() => setRefusal(null)}
        testID="requests.refusal"
      />
    </>
  );
}
