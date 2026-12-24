// The Requests tab (M13) as its route shows it (05 §2: a route file only re-exports a screen): the tab's
// large title for its stack, and the pure RequestsScreen fed by useRideRequests (B33, Z2). A card will open its
// request (M29, `/request/<id>`, B33 Z3); Withdraw on a request I sent takes it back and reads the boxes again. Find a
// ride, on the empty screen and under an empty Sent, opens M22 (05 M13).
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { quoteInsert } from '@cousj/api-client';
import { getSupabase } from '../../../lib/supabase';
import { errorText, type AppError } from '../../../lib/errors';
import { AppSnackbar } from '../../../ui';
import { useWithdrawRequest } from '../../trip';
import { useRideRequests } from '../requests-queries';
import { useRowEffects } from '../use-row-effects';
import { RequestsScreen } from './RequestsScreen';

const noRow = () => undefined;
const quoter = (id: string, signal: AbortSignal) => quoteInsert(getSupabase(), id, signal);

const NONE: readonly never[] = [];
const REF = 'M13';

export function RequestsTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const { state, refetch } = useRideRequests();
  const { submitting, withdraw } = useWithdrawRequest();
  const [withdrawing, setWithdrawing] = useState<string | undefined>(undefined);
  const [refusal, setRefusal] = useState<AppError | null>(null);
  const failure = refusal === null ? null : errorText(refusal, REF);
  const toAnswer = useRowEffects(state.status === 'ready' ? state.toAnswer : NONE, quoter);
  return (
    <>
      <Stack.Screen options={{ title: t('requests.title') }} />
      <View style={{ flex: 1 }}>
        <RequestsScreen
          state={state.status === 'ready' ? { ...state, toAnswer } : state}
          busyId={submitting ? withdrawing : undefined}
          onOpen={(id) => router.push(`/request/${id}`)}
          onWithdraw={(id) => {
            // A press while a withdraw runs sends nothing, so the busy mark stays on the card that is running.
            if (submitting) return;
            setWithdrawing(id);
            setRefusal(null);
            // Whatever the answer (taken back, already expired or gone), the boxes are read again for the truth.
            void withdraw(id).then((answer) => {
              if (answer === null) return;
              if (!answer.ok) setRefusal(answer.error);
              refetch();
            });
          }}
          onRemoveRideRequest={noRow}
          onFindRide={() => router.push('/find')}
          onRetry={refetch}
          onHelp={() => router.push('/help')}
        />
        <AppSnackbar
          visible={failure !== null}
          message={failure === null ? '' : t(failure.key, failure.params)}
          onDismiss={() => setRefusal(null)}
          testID="requests.refusal"
        />
      </View>
    </>
  );
}
