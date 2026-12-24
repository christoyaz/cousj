// M26 wired (05 M26, §3.2 `(app)/trip/[tripId]/index.tsx`; B28 part 4, with B31): what the trip's route shows.
// It reads get_trip (useTrip): the driver relation is the driver's sheet, whose requests row opens the Requests
// tab; every other answer is the passenger's page (B31's PassengerTrip): the requester's page, a booked
// passenger's (B38), or none for not_found (a prospect reads the find session's row; a trip no read knows is "no longer available"). The
// link's `show=driver` opens the driver's card there (M23). Another failure is an ErrorState with Try again.
// The page reads the trip again each time it comes back into view (after M30's Save changes; B36 part 4c), not
// on its first focus, which is the first read's; the trip shown stays until the answer. It also joins the trip's
// topic while in view and reads again when the topic says the trip changed or joins (useTripTopic, B38; 05 §8,
// the same refresh as the trip day's), so a booking, a cancel or an edit shows without a pull, for the driver and
// a booked passenger only: nobody else is let into the topic (08 §6.8), so a requester joins none.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { ErrorState } from '../../../ui';
import { useTrip } from '../useTrip';
import { useNow } from '../useNow';
import { useTripTopic } from '../useTripTopic';
import { EmergencyButton, emergencyEntry } from '../../emergency';
import { DriverTripPage } from './DriverTripPage';
import { PassengerTrip } from './PassengerTrip';

const REF = 'M26';

export function TripRoute() {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();
  // Ticks, so Emergency appears at T-60 on a page left open (05 M26).
  const now = useNow();
  const {
    tripId = '',
    show,
    sheet,
  } = useLocalSearchParams<{ tripId?: string; show?: string; sheet?: string }>();
  const { query, refetch } = useTrip(tripId);
  // Only the trip's driver and a booked passenger are let into the topic (08 §6.8); the first read says which.
  const relation = query.status === 'ready' ? query.trip.relation : null;
  useTripTopic(tripId, refetch, relation === 'driver' || relation === 'passenger');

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
          testID="trip.error"
        />
      </View>
    );
  }
  if (query.status === 'ready' && query.trip.relation === 'driver') {
    return (
      <>
        <DriverTripPage trip={query.trip} now={new Date()} onChanged={refetch} />
        <EmergencyButton tripId={tripId} entry={emergencyEntry(query.trip, now)} />
      </>
    );
  }
  return (
    <>
      <PassengerTrip
        tripId={tripId}
        page={query.status === 'ready' && query.trip.relation !== 'driver' ? query.trip : null}
        onChanged={refetch}
        showDriver={show === 'driver'}
        openChanges={sheet === 'changes'}
      />
      {query.status === 'ready' && query.trip.relation === 'passenger' ? (
        <EmergencyButton
          tripId={tripId}
          entry={emergencyEntry(query.trip, now, query.trip.myBooking.status)}
        />
      ) : null}
    </>
  );
}
