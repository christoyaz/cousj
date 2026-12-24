// The Requests tab (M13) as its route shows it (05 §2: a route file only re-exports a screen): the tab's
// large title for its stack, and the pure RequestsScreen fed by useRideRequests (B33, Z2). A card will open its
// request (M29, `/request/<id>`, B33 Z3); Withdraw on a request I sent takes it back and reads the boxes again. Find a
// ride, on the empty screen and under an empty Sent, opens M22 (05 M13).
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWithdrawRequest } from '../../trip';
import { useRideRequests } from '../requests-queries';
import { RequestsScreen } from './RequestsScreen';

const noRow = () => undefined;

export function RequestsTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const { state, refetch } = useRideRequests();
  const { submitting, withdraw } = useWithdrawRequest();
  const [withdrawing, setWithdrawing] = useState<string | undefined>(undefined);
  return (
    <>
      <Stack.Screen options={{ title: t('requests.title') }} />
      <RequestsScreen
        state={state}
        busyId={submitting ? withdrawing : undefined}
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
        onRemoveRideRequest={noRow}
        onFindRide={() => router.push('/find')}
        onRetry={refetch}
        onHelp={() => router.push('/help')}
      />
    </>
  );
}
