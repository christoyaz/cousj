// M36's route for the trip's driver (05 M36, §3.2 `(app)/trip/[tripId]/day.tsx`; B38): reads get_trip (useTrip) under
// 05 §4.4's 10 s, shows the driver's trip day, and reads the trip again after each tap (Start trip, « I'm here »,
// « Absent », Arrived). Navigate opens M37 (`trip/[tripId]/navigate`). A booked passenger stays here too (the
// passenger's day: PassengerDayScreen); anyone else, and a trip no read knows, go to the trip's page (M26), which says
// what there is to say. A failed read is an
// ErrorState with Try again. The clock ticks every 30 s (useNow), so a button opens without a tap, and the trip
// topic (useTripTopic) reads the trip again when it changes, for the driver's day and the passenger's alike.
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { ErrorState } from '../../../ui';
import { LiveConsentHost } from '../../live/components/LiveConsentHost';
import { endLiveSharing } from '../../live/live-start';
import { useLiveCar } from '../../live/useLiveCar';
import { driverDay } from '../trip-day-driver';
import { passengerDay } from '../trip-day-passenger';
import { useNow } from '../useNow';
import { useTrip } from '../useTrip';
import { useTripDayActions } from '../useTripDayActions';
import { useTripTopic } from '../useTripTopic';
import { usePassengerDayActions } from '../usePassengerDayActions';
import { usePickupCode } from '../usePickupCode';
import { PassengerDayScreen, type PassengerDayPage } from './PassengerDayScreen';
import { TripDayScreen } from './TripDayScreen';

const REF = 'M36';

/** The booked passenger's page: its hooks live here so a driver's day makes no chat read. */
function PassengerDayRoute({ trip, onChanged }: { trip: PassengerDayPage; onChanged: () => void }) {
  const router = useRouter();
  const { tripId = '' } = useLocalSearchParams<{ tripId?: string }>();
  const now = useNow();
  const actions = usePassengerDayActions(tripId, trip.myBooking.id, onChanged);
  const pickupCode = usePickupCode(
    trip.myBooking.id,
    passengerDay(trip, now).code,
    trip.myBooking.status,
    trip,
  );
  // The driver's live car while the trip is under way; the session is read again each time the trip is (trip.updated,
  // roster.changed and a return into view all read it), so the trip object is the key.
  // only a confirmed or boarded seat may watch (rls_can_watch_live): a no-show or disputed seat would read "not shared"
  const live =
    passengerDay(trip, now).status === 'live' &&
    (trip.myBooking.status === 'confirmed' || trip.myBooking.status === 'boarded');
  const car = useLiveCar(tripId, live, trip);
  return (
    <PassengerDayScreen
      trip={trip}
      now={now}
      actions={actions}
      pickupCode={pickupCode}
      car={car}
      onBack={() => router.back()}
      onDriver={(userId) => router.push({ pathname: '/person/[userId]', params: { userId } })}
      onMessage={(conversationId) =>
        router.push({ pathname: '/chat/[conversationId]', params: { conversationId } })
      }
    />
  );
}

export function TripDayRoute() {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const { tripId = '' } = useLocalSearchParams<{ tripId?: string }>();
  const { query, refetch } = useTrip(tripId);
  const now = useNow();
  const actions = useTripDayActions(tripId, refetch);
  useTripTopic(tripId, refetch);
  // The trip is over (arrived, completed, cancelled): sharing ends with it (04 §5.7), whichever screen started it.
  const overTrip =
    query.status === 'ready' &&
    query.trip.relation === 'driver' &&
    driverDay(query.trip, now).bar === 'over'
      ? query.trip.id
      : null;
  useEffect(() => {
    if (overTrip !== null) void endLiveSharing(overTrip);
  }, [overTrip]);

  if (query.status === 'loading') {
    return <View style={{ flex: 1, backgroundColor: theme.colors.surface }} />;
  }
  if (query.status === 'error') {
    const failure = errorText(query.error, REF);
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <ErrorState
          text={t(failure.key, failure.params)}
          onRetry={refetch}
          onHelp={() => router.push('/help')}
          retrying={query.retrying}
          testID="tripday.error"
        />
      </View>
    );
  }
  // get_trip's passenger page is the booked passenger's (parsePassengerTrip).
  if (query.status === 'ready' && query.trip.relation === 'passenger') {
    return <PassengerDayRoute trip={query.trip} onChanged={refetch} />;
  }
  if (query.status === 'notFound' || query.trip.relation !== 'driver') {
    return <Redirect href={`/trip/${tripId}`} />;
  }
  return (
    <>
      <TripDayScreen
        trip={query.trip}
        now={now}
        actions={actions}
        onBack={() => router.back()}
        onNavigate={() =>
          router.push({ pathname: '/trip/[tripId]/navigate', params: { tripId: query.trip.id } })
        }
      />
      {actions.consent === null ? null : (
        <LiveConsentHost
          recording={actions.consent.recording}
          grantError={actions.consent.error}
          onAccept={actions.acceptConsent}
          onNotNow={actions.declineConsent}
        />
      )}
    </>
  );
}
