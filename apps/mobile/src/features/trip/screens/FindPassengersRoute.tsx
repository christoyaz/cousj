// M28 wired (05 M28, §3.2 `(app)/trip/[tripId]/passengers.tsx`; B32 part M28-P3): the trip is read first and the
// pin search (rate-limited, 08 §14.2) starts only for the trip's own driver. Another relation, a trip no longer
// scheduled (the search would say invalid_state), an unknown trip or a pin not_found goes to the trip page; so does an invite that finds the trip gone (B32 P4b). A failed
// trip read has its own Try again; a failed pin read has the sheet's. Pins are never read again on focus. Back opens
// the trip page when there is no history (a deep link).
import type { DriverTrip } from '@cousj/api-client';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { ErrorState, Skeleton } from '../../../ui';
import { useInviteAction } from '../useInviteAction';
import { usePassengerPins } from '../usePassengerPins';
import { useTrip } from '../useTrip';
import { DayStatePage } from './DayStatePage';
import { FindPassengersScreen } from './FindPassengersScreen';
import { OfflineNotice } from '../../connection';

const REF = 'M28';

/** The driver's page: its hook lives here so the pin search starts only once the trip is known to be the caller's. */
function DriverPins({
  trip,
  onBack,
  onHelp,
}: {
  trip: DriverTrip;
  onBack: () => void;
  onHelp: () => void;
}) {
  const { query, refetch, markInvited, dropPin } = usePassengerPins(trip.id);
  const invite = useInviteAction(trip.id, { markInvited, dropPin });
  if (query.status === 'notFound' || invite.failure?.kind === 'tripGone') {
    return <Redirect href={`/trip/${trip.id}`} />;
  }
  return (
    <FindPassengersScreen
      trip={trip}
      query={query}
      invite={invite}
      onRetry={refetch}
      onBack={onBack}
      onHelp={onHelp}
    />
  );
}

export function FindPassengersRoute() {
  const { t } = useTranslation();
  const router = useRouter();
  const { tripId = '' } = useLocalSearchParams<{ tripId?: string }>();
  const { query, refetch } = useTrip(tripId);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace(`/trip/${tripId}`));

  // The trip read first: a placeholder after 300 ms (05 §4.1 S-LOAD) or its failure (S-ERR), each with a way out.
  if (query.status === 'loading') {
    return (
      <DayStatePage onBack={goBack} testID="find-passengers.loading">
        <OfflineNotice loaded={false} />
        <Skeleton
          screen={t('trip.passengers.loading.screen')}
          rows={2}
          testID="find-passengers.loading"
        />
      </DayStatePage>
    );
  }
  if (query.status === 'error') {
    const failure = errorText(query.error, REF);
    return (
      <DayStatePage onBack={goBack} testID="find-passengers.trip-error">
        <OfflineNotice loaded={false} />
        <ErrorState
          text={t(failure.key, failure.params)}
          onRetry={refetch}
          onHelp={() => router.push('/help')}
          retrying={query.retrying}
          testID="find-passengers.trip-error"
        />
      </DayStatePage>
    );
  }
  if (
    query.status === 'notFound' ||
    query.trip.relation !== 'driver' ||
    query.trip.status !== 'scheduled'
  ) {
    return <Redirect href={`/trip/${tripId}`} />;
  }
  return <DriverPins trip={query.trip} onBack={goBack} onHelp={() => router.push('/help')} />;
}
