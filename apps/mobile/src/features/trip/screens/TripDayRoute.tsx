// M36's route for the trip's driver (05 M36, §3.2 `(app)/trip/[tripId]/day.tsx`; B38): reads get_trip (useTrip) under
// 05 §4.4's 10 s, shows the driver's trip day, and reads the trip again after each tap (Start trip, « I'm here »,
// « Absent », Arrived). Navigate opens M37 (`trip/[tripId]/navigate`). A booked passenger stays here too (the
// passenger's day: PassengerDayScreen); anyone else, and a trip no read knows, go to the trip's page (M26), which says
// what there is to say. A failed read is an
// ErrorState with Try again. The clock ticks every 30 s (useNow), so a button opens without a tap, and the trip
// topic (useTripTopic) reads the trip again when it changes, for the driver's day and the passenger's alike. Once the
// trip has arrived the wrap-up (M40) opens over it, for either (WrapUpHost).
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { ErrorState, Skeleton } from '../../../ui';
import { LiveConsentHost } from '../../live/components/LiveConsentHost';
import { endLiveSharing } from '../../live/live-start';
import { useLiveCar } from '../../live/useLiveCar';
import { TripCar } from '../../vehicles';
import { driverDay } from '../trip-day-driver';
import { passengerDay } from '../trip-day-passenger';
import { useNow } from '../useNow';
import { useTrip } from '../useTrip';
import { useTripDayActions } from '../useTripDayActions';
import { useTripTopic } from '../useTripTopic';
import { usePassengerDayActions } from '../usePassengerDayActions';
import { usePickupCode } from '../usePickupCode';
import { DayStatePage } from './DayStatePage';
import { PassengerDayScreen, type PassengerDayPage } from './PassengerDayScreen';
import { TripDayScreen } from './TripDayScreen';
import { hiddenFromAccessibility } from '../../../ui/state';
import { passengerSeatMarked } from '../trip-wrap-up';
import { hasWrapUp, opensWrapUp, WrapUpHost } from './WrapUpHost';
import { EmergencyButton, emergencyEntry, useEmergency } from '../../emergency';

const REF = 'M36';

/** The booked passenger's page: its hooks live here so a driver's day makes no chat read. */
function PassengerDayRoute({
  trip,
  onChanged,
  wrapUp,
}: {
  trip: PassengerDayPage;
  onChanged: () => void;
  wrapUp: { closed: boolean; onDone: () => void; onRate: (bookingId: string) => void };
}) {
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
  // The driver's live car once the driver has tapped Start trip; the session is read again each time the trip is (trip.updated,
  // roster.changed and a return into view all read it), so the trip object is the key.
  // only a confirmed or boarded seat may watch (rls_can_watch_live): a no-show or disputed seat would read "not shared"
  const live =
    passengerDay(trip, now).status === 'live' &&
    (trip.myBooking.status === 'confirmed' || trip.myBooking.status === 'boarded');
  const car = useLiveCar(tripId, live, trip);
  // My mark or my result is read here while the trip still runs for the others (05 M39 Accept, M40, §6.8): a seat
  // marked absent (or under review) reads and contests it, a seat dropped off shows its result.
  const absent = passengerSeatMarked(trip.status, trip.myBooking.status);
  const early = trip.myBooking.status === 'completed';
  // early also covers an interrupted trip on which my seat had completed
  const up = opensWrapUp(trip.status, absent || early, early);
  const focused = useIsFocused();
  return (
    <>
      <View style={{ flex: 1 }} {...(up && !wrapUp.closed ? hiddenFromAccessibility : {})}>
        <PassengerDayScreen
          trip={trip}
          now={now}
          actions={actions}
          pickupCode={pickupCode}
          car={car}
          focused={focused}
          // The plate goes with the seat, and the driver's edit may change the car: read again on either.
          vehicle={
            <TripCar key={`${trip.myBooking.status}:${String(trip.editSeq)}`} tripId={trip.id} />
          }
          onBack={() => router.back()}
          onDriver={(userId) =>
            router.push({
              pathname: '/person/[userId]',
              params: { userId, context: `trip:${trip.id}` },
            })
          }
          onMessage={(conversationId) =>
            router.push({ pathname: '/chat/[conversationId]', params: { conversationId } })
          }
        />
        <EmergencyButton tripId={tripId} entry={emergencyEntry(trip, now, trip.myBooking.status)} />
      </View>
      <WrapUpHost
        tripId={trip.id}
        status={trip.status}
        viewer="passenger"
        direction={trip.direction}
        campus={trip.campus.shortName}
        campusCode={trip.campus.code}
        absent={absent}
        early={early}
        completedSeat={early}
        review={trip.myBooking.status === 'disputed'}
        closed={wrapUp.closed}
        onDone={wrapUp.onDone}
        onRate={wrapUp.onRate}
      />
    </>
  );
}

export function TripDayRoute() {
  const urgence = useEmergency().status === 'on';
  const { t } = useTranslation();
  const router = useRouter();
  const { tripId = '' } = useLocalSearchParams<{ tripId?: string }>();
  const { query, refetch } = useTrip(tripId, { keepOnFailure: true });
  // Done on the wrap-up (M40) is kept here, so a failed read of the trip, which unmounts the day, does not open it again.
  // It names the trip it was pressed for, so another trip's day opened in this same screen shows its own.
  const [wrapUpClosedFor, setWrapUpClosedFor] = useState<string | null>(null);
  const wrapUpClosed = wrapUpClosedFor === tripId;
  // A notice tapped over the day opens M26 with its own sheet: this one steps back meanwhile, so there is one.
  const away = !useIsFocused();
  // The wrap-up also steps back while M48 is open, and comes back with the riders still to rate.
  const wrapUp = {
    closed: wrapUpClosed || away,
    onDone: () => setWrapUpClosedFor(tripId),
    onRate: (bookingId: string) => router.push(`/rate/${bookingId}`),
  };
  const now = useNow();
  const actions = useTripDayActions(tripId, refetch);
  useTripTopic(tripId, refetch);
  // The clock starts a trip at its departure and says so on the trip topic. A message that is late or lost must not
  // leave the open day on « Start trip » with no « Arrived »: past the departure, a day that still reads the trip as
  // not started reads it again at each tick of the clock (every 30 s, until the trip reads as started).
  const notStarted =
    query.status === 'ready' &&
    (query.trip.status === 'scheduled' || query.trip.status === 'boarding') &&
    now.getTime() >= Date.parse(query.trip.departureAt);
  // (The read the screen made when it opened counts: only a later tick reads again.)
  const openedAt = useRef(now);
  useEffect(() => {
    if (notStarted && now !== openedAt.current) refetch();
  }, [notStarted, now, refetch]);
  // Back from the background with the day still open: the clock, the driver or a cancel may have changed the trip
  // while the phone was away and the topic's messages do not arrive then, so the day reads the trip again.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refetch();
    });
    return () => subscription.remove();
  }, [refetch]);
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
    return (
      <DayStatePage onBack={() => router.back()} testID="tripday.loading">
        <Skeleton screen={t('tripday.loading.screen')} rows={2} testID="tripday.loading" />
      </DayStatePage>
    );
  }
  if (query.status === 'error') {
    const failure = errorText(query.error, REF);
    return (
      <DayStatePage onBack={() => router.back()} testID="tripday.error">
        <ErrorState
          text={t(failure.key, failure.params)}
          onRetry={refetch}
          onHelp={() => router.push('/help')}
          retrying={query.retrying}
          testID="tripday.error"
        />
      </DayStatePage>
    );
  }
  // get_trip's passenger page is the booked passenger's (parsePassengerTrip).
  if (query.status === 'ready' && query.trip.relation === 'passenger') {
    return <PassengerDayRoute trip={query.trip} onChanged={refetch} wrapUp={wrapUp} />;
  }
  if (query.status === 'notFound' || query.trip.relation !== 'driver') {
    return <Redirect href={`/trip/${tripId}`} />;
  }
  const completedSeat = query.trip.seats.some((seat) => seat.status === 'completed');
  return (
    <>
      <View
        style={{ flex: 1 }}
        {...(hasWrapUp(query.trip.status, completedSeat) && !wrapUpClosed
          ? hiddenFromAccessibility
          : {})}
      >
        <TripDayScreen
          trip={query.trip}
          now={now}
          actions={actions}
          onChanged={refetch}
          // 03 TR-7: an accident or an emergency opens M50. The trip is over, so there is none to share.
          onInterrupted={(reason) => {
            if (urgence && (reason === 'accident' || reason === 'emergency')) {
              router.push('/emergency');
            }
          }}
          onBack={() => router.back()}
          onNavigate={() =>
            router.push({ pathname: '/trip/[tripId]/navigate', params: { tripId: query.trip.id } })
          }
          overlay={
            <EmergencyButton tripId={query.trip.id} entry={emergencyEntry(query.trip, now)} />
          }
        />
      </View>
      <WrapUpHost
        tripId={query.trip.id}
        status={query.trip.status}
        viewer="driver"
        completedSeat={completedSeat}
        direction={query.trip.direction}
        campus={query.trip.campus.shortName}
        campusCode={query.trip.campus.code}
        closed={wrapUp.closed}
        onDone={wrapUp.onDone}
        onRate={wrapUp.onRate}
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
