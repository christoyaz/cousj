// M23, the results, wired (05 M23, S0-94; B30): what the `(app)/find/results` route shows. It reads the search M22
// asked (the find session) once, through useSearchTrips: one search_trips call, read again only by Try again
// (05 §10). The rows stay in the server's order; each is kept in the find session, so the trip (M26) and its
// driver's card (M35) open from the row by the trip id. The window shown is the server's time fit (03 §4.4), read
// with get_search_time_window (04 §2.5). With no search (the app restarted on this page) it goes back to M22. The map behind the
// three-height sheet is built (B14b, B27). Post my request (M24, B32) opens from the bar, also with no match: one
// create_passenger_request, then the sheet closes and "Request posted" shows over this page; a refusal stays in the sheet.
import type { SearchTrip } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TFunction } from 'i18next';
import { formatTime } from '../../../lib/time';
import { errorText, type AppError } from '../../../lib/errors';
import { searchTripMap, TripRouteMap } from '../../../map';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar, ModalSheet } from '../../../ui';
import { useCampusPoints } from '../../campuses';
import { costLine, useTripCosts } from '../../cost-share';
import { beirutInstant } from '../../publish';
import { FloatingBack } from '../../trip';
import { savedRideDays } from '../saved-ride-text';
import { rideFromSearch } from '../saved-search';
import { useSearchTrips, useSearchWindowMin } from '../search-queries';
import { useAlertMe, type AlertOutcome } from '../useAlertMe';
import { usePostRequest } from '../usePostRequest';
import { currentSearch, rememberResults, type FindSearch } from '../session';
import { PostRequestSheet } from './PostRequestSheet';
import { SavedResults } from './SavedResults';
import { FIND_HORIZON_DAYS } from '../search-window';
import {
  SearchResultsScreen,
  type SearchResult,
  type SearchResultsState,
} from './SearchResultsScreen';

const REF = 'M23';
const REF_POST = 'M24';
/** 03 §4.4: the time fit's default, ± 30 min around the asked time, until the server's is read. */
const DEFAULT_FIT_MIN = 30;

export function ResultsRoute() {
  const { saved, at } = useLocalSearchParams<{ saved?: string; at?: string }>();
  if (typeof saved === 'string') {
    return (
      <SavedResults key={`${saved}:${at}`} id={saved} at={at}>
        {(search) => <Results search={search} />}
      </SavedResults>
    );
  }
  return <AskedResults />;
}

function AskedResults() {
  // The search this page shows: the one asked when it opened, kept while it is open.
  const [search] = useState(currentSearch);
  if (search === null) return <Redirect href="/find" />;
  return <Results search={search} />;
}

function Results({ search }: { search: FindSearch }) {
  const [attempt, setAttempt] = useState(0);
  const fitMs = (useSearchWindowMin(attempt) ?? DEFAULT_FIT_MIN) * 60_000;
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [sheetHeight, setSheetHeight] = useState(0);
  const [sheetIndex, setSheetIndex] = useState<0 | 1 | 2>(0);
  const { query, retry } = useSearchTrips(search.query);
  const [posting, setPosting] = useState(false);
  const [posted, setPosted] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const postRequest = usePostRequest(search);
  const alert = useAlertMe();
  // Each outcome is a new snackbar, so a second save is announced too; null when none is shown.
  const [alerted, setAlerted] = useState<{ n: number; outcome: AlertOutcome | null }>({
    n: 0,
    outcome: null,
  });

  useEffect(() => {
    if (query.status === 'ready') rememberResults(search, query.trips);
  }, [query, search]);

  const costs = useTripCosts(
    query.status === 'ready' ? query.trips.map((trip) => trip.tripId) : [],
  );

  const asked = beirutInstant(search.query.localDate, search.query.localTime);
  let state: SearchResultsState;
  if (query.status === 'loading') {
    state = { status: 'loading' };
  } else if (query.status === 'error') {
    const shown = findErrorText(query.error, REF);
    state = { status: 'error', message: t(shown.key, shown.params), retrying: query.retrying };
  } else {
    const results = query.trips
      .map(toResult)
      .filter((row) => row !== null)
      .map((row) => {
        const price = costs.get(row.tripId);
        // The amount already counts the rider looking, so the last seat is theirs and nothing can drop.
        return price === undefined
          ? row
          : { ...row, cost: costLine(t, price, { canDrop: row.seatsLeft > 1 }) };
      });
    state = { status: 'ready', results, estimated: query.estimated };
  }

  // The map behind the results (JD1): the best match's line (the first row shown) and my searched point.
  const trips = query.status === 'ready' ? query.trips : null;
  // With no match no row names the campus: its point comes from the campuses read, so the map stays (S0-94).
  const points = useCampusPoints();
  const { top } = useSafeAreaInsets();
  const campusAt =
    points.status === 'ready'
      ? points.points.find(({ code }) => code === search.campus.code)?.at
      : undefined;
  const map = useMemo(
    () =>
      trips === null
        ? null
        : searchTripMap(
            trips.filter((trip) => toResult(trip) !== null),
            trips.map(toResult).find((row) => row !== null)?.tripId ?? null,
            search.campus.code,
            search.place,
            // The pickup estimate at my point, or when it leaves the campus; never the driver's start time.
            (trip) => {
              if (trip.direction === 'from_campus') {
                const time = formatTime(new Date(trip.departureAt));
                return t('map.chip.leaves', { code: search.campus.code, time });
              }
              return trip.estPickupEtaAt === null
                ? undefined
                : t('map.chip.pickup', { time: formatTime(new Date(trip.estPickupEtaAt)) });
            },
            campusAt,
          ),
    [trips, search, t, campusAt],
  );

  const onPost = ({ note }: { note: string }) => {
    setPostError(null);
    void postRequest.post(note).then((result) => {
      if (result === null) return;
      if (result.ok) {
        setPosting(false);
        setPosted(true);
        return;
      }
      const shown = postErrorText(result.error);
      setPostError(t(shown.key, shown.params));
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      {map === null ? null : (
        <View style={{ flex: 1 }}>
          <TripRouteMap
            data={map}
            sheetHeight={sheetHeight}
            sheetIndex={sheetIndex}
            topCover={top + theme.space['2'] + tokens.size.touchMin}
          />
        </View>
      )}
      <SearchResultsScreen
        campus={search.campus}
        direction={search.query.direction}
        timeWindow={{
          from: new Date(asked.getTime() - fitMs),
          to: new Date(asked.getTime() + fitMs),
        }}
        state={state}
        onOpenTrip={(tripId) => router.push({ pathname: '/trip/[tripId]', params: { tripId } })}
        onOpenDriver={(tripId) =>
          router.push({ pathname: '/trip/[tripId]', params: { tripId, show: 'driver' } })
        }
        onRetry={() => {
          setAttempt((count) => count + 1);
          retry();
        }}
        onHelp={() => router.push('/help')}
        onSheetHeight={(height, index) => {
          setSheetHeight(height);
          setSheetIndex(index);
        }}
        onAlertMe={
          alert.offered
            ? () => {
                setAlerted((last) => ({ n: last.n, outcome: null }));
                void alert.save(rideFromSearch(search)).then((outcome) => {
                  if (outcome !== null) setAlerted((last) => ({ n: last.n + 1, outcome }));
                });
              }
            : undefined
        }
        alerting={alert.saving}
        onPostRequest={() => {
          setPostError(null);
          setPosting(true);
        }}
      />
      <ModalSheet
        visible={posting}
        busy={postRequest.submitting}
        onDismiss={() => setPosting(false)}
        testID="find.post.sheet"
      >
        <PostRequestSheet
          place={search.place.label}
          campus={search.campus}
          direction={search.query.direction}
          at={asked}
          now={new Date()}
          onSubmit={onPost}
          onClose={() => setPosting(false)}
          submitting={postRequest.submitting}
          error={postError ?? undefined}
        />
      </ModalSheet>
      <View
        pointerEvents="box-none"
        testID="find.post.snackbar-slot"
        style={{
          position: 'absolute',
          top: theme.space['0'],
          start: theme.space['0'],
          end: theme.space['0'],
          bottom: sheetHeight,
        }}
      >
        <AppSnackbar
          visible={posted}
          message={t('find.post.posted')}
          onDismiss={() => setPosted(false)}
          testID="find.post.posted"
        />
        <AppSnackbar
          key={alerted.n}
          visible={alerted.outcome !== null}
          message={alerted.outcome === null ? '' : alertText(t, alerted.outcome, search)}
          onDismiss={() => setAlerted((last) => ({ n: last.n, outcome: null }))}
          testID="find.alert.outcome"
        />
      </View>
      {/* After the sheet, so a tall peek never covers the only way back. */}
      <FloatingBack testID="find-back" onBack={() => router.back()} />
    </View>
  );
}

/** How "Alert me" ended; saved, it says which rides it will tell about (narrower than the page to a campus). */
function alertText(t: TFunction, outcome: AlertOutcome, search: FindSearch): string {
  if (outcome === 'limit') return t(tk('find.alert.limit'));
  if (outcome === 'failed') return t(tk('find.alert.failed'));
  const { direction, windowStart, windowEnd } = rideFromSearch(search);
  const days = savedRideDays(rideFromSearch(search).weekdays, t);
  return direction === 'to_campus'
    ? t(tk('find.alert.saved.to'), { time: windowEnd, days })
    : t(tk('find.alert.saved.from'), { from: windowStart, to: windowEnd, days });
}

/** M24's refusal as words: the two pin caps (03 §3.3) have their own texts, not "too many actions in a minute". The
 * open-pin cap names its setting in `limit`; the daily cap comes from private.rl_hit, whose `limit` is the number
 * (create_passenger_request has no other rate limit). */
function postErrorText(error: AppError) {
  if (error.code === 'rate_limited') {
    return error.params?.['limit'] === 'pin.max_open_per_passenger'
      ? { key: tk('find.post.error.tooManyOpen'), params: {} }
      : { key: tk('find.post.error.tooManyToday'), params: {} };
  }
  return findErrorText(error, REF_POST);
}

/** errors.horizon_exceeded is the driver's sentence ("Trips can be published…"): a passenger's search and post
 * get their own. A time already passed keeps errorText's. `not_found` on the campus is a campus closed since it
 * was chosen, not a trip (03 `search_trips`). */
function findErrorText(error: AppError, ref: string) {
  if (error.code === 'not_found' && error.params?.['field'] === 'campus_id') {
    return { key: tk('find.error.campusClosed'), params: {} };
  }
  if (error.code === 'horizon_exceeded' && error.params?.['rule'] !== 'past') {
    const days = error.params?.['days'];
    return {
      key: tk('find.error.tooFar'),
      params: { days: typeof days === 'number' ? days : FIND_HORIZON_DAYS } as Record<
        string,
        string | number
      >,
    };
  }
  return errorText(error, ref);
}

/** A search row as the card shows it, in the asked direction; a to-campus row with no promise is dropped (03
 * §4.4: it cannot happen). With no pickup estimate (a trip with no route duration), the pickup is the departure:
 * the earliest it can be. */
function toResult(trip: SearchTrip): SearchResult | null {
  const driver = {
    name: `${trip.driver.firstName} ${trip.driver.lastName}`,
    verified: trip.driver.verified,
  };
  if (trip.direction === 'from_campus') {
    return {
      tripId: trip.tripId,
      driver,
      seatsLeft: trip.seatsLeft,
      times: { direction: 'from_campus', departsAt: new Date(trip.departureAt) },
    };
  }
  if (trip.latestArrivalAt === null) return null;
  return {
    tripId: trip.tripId,
    driver,
    seatsLeft: trip.seatsLeft,
    times: {
      direction: 'to_campus',
      pickupEtaAt: new Date(trip.estPickupEtaAt ?? trip.departureAt),
      latestArrivalAt: new Date(trip.latestArrivalAt),
    },
  };
}
