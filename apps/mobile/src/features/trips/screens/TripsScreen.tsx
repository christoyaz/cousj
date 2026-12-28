// M12 My trips (05 M12, §3.3; B25, B28, B36 part 4b): the large title, then the list read from list_my_trips
// (useMyTrips): the chips All · Driving · Riding, Upcoming and Past, each row opening its trip (M26). With no
// trip at all, 07 §5.11's Upcoming empty line, with Find a ride (M22 "Where to?", B30) and Offer a ride (M16,
// B28) under it (05 M12 States). The header holds Home's bell in every state (§3.3). A failed read is an
// ErrorState with Try again; over rows already loaded it is the "Couldn't refresh." strip above the list, except
// offline, where S-OFF's strip stands alone (05 §4.1).
import { tokens } from '@cousj/design-tokens';
import { Stack, useIsFocused, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { ErrorState } from '../../../ui';
import { lockedLine, useTripCosts } from '../../cost-share';
import { BellButton, useHomeBell } from '../../home';
import { usePendingRatings } from '../../ratings/usePendingRatings';
import { TabShell } from '../../shell';
import { useMyTrips } from '../useMyTrips';
import { TripsList, type TripsFilter, type TripsStatus } from './TripsList';
import { OfflineNotice } from '../../connection';
import { useConnection } from '../../../lib/connection';

const REF = 'M12';
const PAYS: ReadonlySet<TripsStatus> = new Set([
  'confirmed',
  'changed',
  'on_board',
  'completed',
  'absent',
  'under_review',
]);

export function TripsScreen() {
  const { t } = useTranslation();
  const theme = useAppTheme();
  // Offline, the strip takes the place of the gap under the title (S0-70: at the top of the content).
  const { offline } = useConnection();
  const router = useRouter();
  const [filter, setFilter] = useState<TripsFilter>('all');
  const { query, refetch } = useMyTrips(filter);
  const unread = useHomeBell();
  // Read again each time the tab comes back, so a ride just rated loses its Rate.
  const past = query.status === 'ready' && query.past.length > 0;
  const ratings = usePendingRatings(useIsFocused() && past).query;
  const toRate =
    ratings.status === 'ready'
      ? ratings.rides.map(({ tripId, bookingId, other }) => ({
          tripId,
          bookingId,
          name: other.name,
        }))
      : [];
  // A seat that stands, or that was missed, has an amount to say; a cancelled one has none.
  const rides =
    query.status === 'ready'
      ? [...query.upcoming, ...query.past].filter(
          (item) => item.side === 'riding' && PAYS.has(item.status),
        )
      : [];
  // Upcoming first: the read takes 50 trips at most.
  const read = useTripCosts(
    rides.map((item) => item.id),
    query.status === 'ready' ? query.upcoming : null,
  );
  const costs = new Map<string, string>();
  for (const item of rides) {
    const price = read.get(item.id);
    const line = price === undefined ? null : lockedLine(t, price);
    if (line !== null) costs.set(item.id, line);
  }
  const header = (
    <Stack.Screen
      options={{
        title: t('trips.title'),
        headerRight: () => (
          <BellButton count={unread} onOpen={() => router.push('/notifications')} />
        ),
      }}
    />
  );

  if (
    query.status === 'ready' &&
    !query.refreshFailed &&
    filter === 'all' &&
    query.upcoming.length === 0 &&
    query.past.length === 0
  ) {
    return (
      <>
        {header}
        <TabShell
          title={t('trips.title')}
          screen="trips"
          page="background"
          empty={{
            icon: 'tab.trips',
            text: t('trips.empty'),
            primary: { label: t('common.findRide'), onPress: () => router.push('/find') },
            secondary: { label: t('common.offerRide'), onPress: () => router.push('/publish') },
          }}
        />
      </>
    );
  }
  const failure = query.status === 'error' ? errorText(query.error, REF) : null;
  return (
    <>
      {header}
      <View
        testID="trips"
        style={{
          flex: 1,
          backgroundColor: theme.colors.background,
        }}
      >
        <OfflineNotice loaded={query.status === 'ready'} />
        {!offline && query.status === 'ready' && query.refreshFailed ? (
          <View style={{ paddingHorizontal: tokens.layout.gutter }}>
            <ErrorState loaded onRetry={refetch} retrying={query.retrying} testID="trips.stale" />
          </View>
        ) : null}
        {query.status === 'error' && failure !== null ? (
          // The full error stands clear of the title; only the list sits right under it.
          <View
            testID="trips.error-room"
            style={{ flex: 1, paddingTop: offline ? 0 : theme.space['9'] + theme.space['3'] }}
          >
            <ErrorState
              text={t(failure.key, failure.params)}
              onRetry={refetch}
              onHelp={() => router.push('/help')}
              retrying={query.retrying}
              testID="trips.error"
            />
          </View>
        ) : (
          <TripsList
            filter={filter}
            onFilterChange={setFilter}
            upcoming={query.status === 'ready' ? query.upcoming : []}
            past={query.status === 'ready' ? query.past : []}
            now={new Date()}
            toRate={toRate}
            costs={costs}
            onRate={(bookingId) => router.push(`/rate/${bookingId}`)}
            loading={query.status === 'loading'}
            onFindRide={() => router.push('/find')}
            onOfferRide={() => router.push('/publish')}
            onOpenTrip={(tripId) => router.push({ pathname: '/trip/[tripId]', params: { tripId } })}
          />
        )}
      </View>
    </>
  );
}
