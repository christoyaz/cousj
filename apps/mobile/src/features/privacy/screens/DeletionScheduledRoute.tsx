// `deletion-scheduled` (05 §3.2 as built; B43): the boot gate's page for a member whose deletion is scheduled. The
// date is the boot state's, which is the server's; the trip button comes from get_deletion_blockers (a trip still
// running); a list that cannot be read, when none was read before, says so and offers Try again (one read earlier stays), and it is read again whenever the page is
// focused again and whenever the app returns to the foreground (a trip can start or end meanwhile). Sign out is
// the phone's own.
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useBoot } from '../../boot';
import { signOutHere } from '../../restricted';
import { useDeletionBlockers } from '../queries';
import { DeletionScheduledScreen } from './DeletionScheduledScreen';

export function DeletionScheduledRoute() {
  const router = useRouter();
  const { state } = useBoot();
  const { query, reload } = useDeletionBlockers(true);
  // The first focus is the first read's; each later one, and each return to the foreground, reads again.
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focused.current) reload();
      focused.current = true;
      const subscription = AppState.addEventListener('change', (next) => {
        if (next === 'active') reload();
      });
      return () => subscription.remove();
    }, [reload]),
  );
  const [busy, setBusy] = useState(false);
  if (state?.kind !== 'deletionScheduled') return null;
  const trip =
    query.status === 'ready'
      ? (query.blockers.find((blocker) => blocker.kind === 'trip_in_progress') ?? null)
      : null;
  const tripId = trip?.id ?? null;
  return (
    <DeletionScheduledScreen
      dueAt={state.dueAt}
      tripId={tripId}
      tripCheckFailed={query.status === 'error'}
      onRetry={reload}
      busy={busy}
      onOpenTrip={() => {
        if (tripId !== null) {
          router.push({ pathname: '/trip/[tripId]/day', params: { tripId } });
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
