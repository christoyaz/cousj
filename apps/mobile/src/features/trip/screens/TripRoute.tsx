// M26 wired (05 M26, §3.2 `(app)/trip/[tripId]/index.tsx`; B28 part 4, with B31): what the trip's route shows.
// It reads get_trip (useTrip): the driver relation is the driver's sheet, whose requests row opens the Requests
// tab; every other answer is the passenger's page (B31's PassengerTrip): the requester's page, a booked
// passenger's (B38), or none for not_found (a prospect reads the find session's row; a trip no read knows is "no longer available"). The
// link's `show=driver` opens the driver's card there (M23). Another failure is an ErrorState with Try again.
// The page reads the trip again each time it comes back into view (after M30's Save changes; B36 part 4c), not
// on its first focus, which is the first read's; the trip shown stays until the answer. It also joins the trip's
// topic while in view and reads again when the topic says the trip changed or joins (useTripTopic, B38; 05 §8,
// the same refresh as the trip day's), so a booking, a cancel or an edit shows without a pull, for the driver and
// a booked passenger only: nobody else is let into the topic (08 §6.8), so a requester joins none:
// their page reads again on their own notifications and on a return to the app (useRequesterRefresh), as does the
// driver's (a new request waiting) and a booked passenger's after a gap. With
// `sheet=wrapUp` (a notice's tap) the wrap-up (M40, with the contest) opens over a finished trip, or over a trip
// under way for the passenger marked absent on it, or over an interrupted trip on which a seat had completed.
import { tokens } from '@cousj/design-tokens';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, ErrorState, Skeleton, StatusStrip } from '../../../ui';
import { hiddenFromAccessibility } from '../../../ui/state';
import { useLivePickupAt } from '../useLivePickupAt';
import { useRequesterRefresh } from '../useRequesterRefresh';
import { useTrip } from '../useTrip';
import { useNow } from '../useNow';
import { useTripTopic } from '../useTripTopic';
import { EmergencyButton, emergencyEntry } from '../../emergency';
import { DayStatePage } from './DayStatePage';
import { DriverTripPage } from './DriverTripPage';
import { PassengerTrip } from './PassengerTrip';
import { driverSeatMarked, passengerSeatMarked } from '../trip-wrap-up';
import { opensWrapUp, WrapUpHost } from './WrapUpHost';

const REF = 'M26';

/** 05 §4.9 (S0-66): the round Back floats over the page's top corner; the route has no stack header (the root layout hides it). */
function FloatingBack({ onBack }: { onBack: () => void }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  return (
    <View
      style={{
        position: 'absolute',
        top: top + theme.space['2'],
        start: tokens.layout.gutter,
        borderRadius: theme.radius.full,
        backgroundColor: theme.colors.surface,
      }}
    >
      <AppIconButton
        icon="back"
        color="onSurface"
        outlined
        accessibilityLabel={t('common.back.a11y')}
        onPress={onBack}
        testID="trip.back"
      />
    </View>
  );
}

export function TripRoute() {
  const { t } = useTranslation();
  const router = useRouter();
  // Ticks, so Emergency appears at T-60 on a page left open (05 M26).
  const now = useNow();
  const {
    tripId = '',
    show,
    sheet,
  } = useLocalSearchParams<{ tripId?: string; show?: string; sheet?: string }>();
  // A later read with no answer keeps the page and says so (05 §4.1 S-ERR).
  const { query, refetch, stale } = useTrip(tripId, { keepOnFailure: true });
  // The driver's live time at my pickup (B38b). Not on a page kept after a failed re-read: it may number the stops
  // as they were.
  const livePickupAt = useLivePickupAt(
    !stale && query.status === 'ready' && query.trip.relation === 'passenger' ? query.trip : null,
    new Date(),
  );
  // The page as it was when a write worked: while it is still the one shown, the strip says the change is saved.
  const [writtenOn, setWrittenOn] = useState<object | null>(null);
  // Only the trip's driver and a booked passenger are let into the topic (08 §6.8); the first read says which.
  const relation = query.status === 'ready' ? query.trip.relation : null;
  const inView = useTripTopic(tripId, refetch, relation === 'driver' || relation === 'passenger');
  // Every viewer: the topic carries trips only (a new request for the driver reaches the user: topic alone), and
  // an event sent while the app was away is never replayed. A request just sent shows as pending also while its
  // read got no answer (PassengerTrip's `unreadWrite`), so that page reads too.
  useRequesterRefresh(
    refetch,
    inView && (relation !== null || (stale && query.status === 'notFound')),
  );
  // Done on the wrap-up is kept for the trip it was pressed on, so a re-read does not open it again.
  const [closedFor, setClosedFor] = useState<string | null>(null);

  // The wrap-up steps back while M48 (or any screen over this one) is up, as on the trip day.
  const away = !useIsFocused();
  // Back opens Home when there is no history (a link from a notice).
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  // The first read is a placeholder (after 300 ms, 05 §4.1 S-LOAD) or a failure (S-ERR), each with a way out.
  if (query.status === 'loading') {
    return (
      <DayStatePage onBack={goBack} testID="trip.loading">
        <Skeleton screen={t('trip.loading.screen')} rows={2} testID="trip.loading" />
      </DayStatePage>
    );
  }
  if (query.status === 'error') {
    const failure = errorText(query.error, REF);
    return (
      <DayStatePage onBack={goBack} testID="trip.error">
        <ErrorState
          text={t(failure.key, failure.params)}
          onRetry={refetch}
          onHelp={() => router.push('/help')}
          retrying={query.retrying}
          testID="trip.error"
        />
      </DayStatePage>
    );
  }
  const onChanged = () => {
    setWrittenOn(query);
    refetch();
  };
  const saved = writtenOn === query;
  // A read answered after the write: the request the passenger view sent is now the server's to say.
  const readSinceWrite = writtenOn !== null && !saved;
  const notice = stale ? (
    <StatusStrip
      kind="error"
      text={saved ? t('trip.stale.saved') : t('states.refreshFailed')}
      detail={saved ? t('states.refreshFailed') : t('trip.stale.detail')}
      onPress={refetch}
      action="retry"
      testID="trip.stale"
    />
  ) : undefined;
  const page = query.status === 'ready' && query.trip.relation !== 'driver' ? query.trip : null;
  const view = (
    <View style={{ flex: 1 }}>
      {query.status === 'ready' && query.trip.relation === 'driver' ? (
        <DriverTripPage
          trip={query.trip}
          now={new Date()}
          onChanged={onChanged}
          onClosed={refetch}
          notice={notice}
        />
      ) : (
        <PassengerTrip
          tripId={tripId}
          page={page}
          onChanged={onChanged}
          onClosed={refetch}
          notice={notice}
          unreadWrite={stale && saved}
          readSinceWrite={readSinceWrite}
          showDriver={show === 'driver'}
          openChanges={sheet === 'changes'}
          livePickupAt={livePickupAt}
        />
      )}
      <FloatingBack onBack={goBack} />
      {query.status === 'ready' && query.trip.relation === 'driver' ? (
        <EmergencyButton tripId={tripId} entry={emergencyEntry(query.trip, now)} />
      ) : null}
      {query.status === 'ready' && query.trip.relation === 'passenger' ? (
        <EmergencyButton
          tripId={tripId}
          entry={emergencyEntry(query.trip, now, query.trip.myBooking.status)}
        />
      ) : null}
    </View>
  );
  // A notice about the arrival, a no-show or a contest asks for M40 here (05 §3.2): the driver and a booked
  // passenger only, once the trip is over; a passenger marked absent also while it is under way, to contest (M41).
  const trip = query.status === 'ready' && query.trip.relation !== 'requester' ? query.trip : null;
  // Contesting turns the seat from no_show to disputed; the sheet stays, with "Under review" and Withdraw, while the
  // trip runs (on an interrupted trip a disputed seat does not open it: see passengerSeatMarked).
  const absent =
    trip?.relation === 'passenger' && passengerSeatMarked(trip.status, trip.myBooking.status);
  // A driver whose « Driver didn't come » waits for a contest (or is under review) reads it while the trip runs too.
  const driverMarked =
    trip?.relation === 'driver' &&
    trip.seats.some((seat) => driverSeatMarked(trip.status, seat.status));
  // Under review, who was marked is known only from the result: the title waits for it.
  const review =
    (trip?.relation === 'passenger' && trip.myBooking.status === 'disputed') ||
    (trip?.relation === 'driver' &&
      driverMarked &&
      !trip.seats.some((s) => s.status === 'driver_no_show'));
  if (sheet !== 'wrapUp' || trip === null) return view;
  const completedSeat =
    trip.relation === 'passenger'
      ? trip.myBooking.status === 'completed'
      : trip.seats.some((seat) => seat.status === 'completed');
  if (!opensWrapUp(trip.status, absent || driverMarked, completedSeat)) return view;
  const closed = closedFor === tripId || away;
  return (
    <>
      <View style={{ flex: 1 }} {...(closed ? {} : hiddenFromAccessibility)}>
        {view}
      </View>
      <WrapUpHost
        tripId={trip.id}
        status={trip.status}
        viewer={trip.relation === 'driver' ? 'driver' : 'passenger'}
        direction={trip.direction}
        campus={trip.campus.shortName}
        campusCode={trip.campus.code}
        closed={closed}
        absent={absent}
        early={driverMarked}
        review={review}
        completedSeat={completedSeat}
        onDone={() => setClosedFor(tripId)}
        onRate={(bookingId) => router.push(`/rate/${bookingId}`)}
      />
    </>
  );
}
