// `deletion-scheduled` (05 §3.2 as built; B43): the boot gate's page for a member whose deletion is scheduled. The
// date is the boot state's, which is the server's; the trip button comes from get_deletion_blockers (a trip still
// being driven); a list that cannot be read leaves the page with no trip button. Sign out is the phone's own.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useBoot } from '../../boot';
import { signOutHere } from '../../restricted';
import { useDeletionBlockers } from '../queries';
import { DeletionScheduledScreen } from './DeletionScheduledScreen';

export function DeletionScheduledRoute() {
  const router = useRouter();
  const { state } = useBoot();
  const { query } = useDeletionBlockers();
  const [busy, setBusy] = useState(false);
  if (state?.kind !== 'deletionScheduled') return null;
  const trip =
    query.status === 'ready'
      ? (query.blockers.find((blocker) => blocker.kind === 'trip_in_progress') ?? null)
      : null;
  return (
    <DeletionScheduledScreen
      dueAt={state.dueAt}
      tripId={trip?.id ?? null}
      busy={busy}
      onOpenTrip={() => {
        if (trip !== null) {
          router.push({ pathname: '/trip/[tripId]/day', params: { tripId: trip.id } });
        }
      }}
      onSignOut={() => {
        setBusy(true);
        void signOutHere()
          .then(() => router.replace('/'))
          .finally(() => setBusy(false));
      }}
    />
  );
}
