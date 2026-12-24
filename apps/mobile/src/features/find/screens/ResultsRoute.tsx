// M23, the results, wired (05 M23, S0-94; B30): what the `(app)/find/results` route shows. It reads the search M22
// asked (the find session) once, through useSearchTrips: one search_trips call, read again only by Try again
// (05 §10). The rows stay in the server's order; each is kept in the find session, so the trip (M26) and its
// driver's card (M35) open from the row by the trip id. The window shown is the server's time fit, the asked time
// ± 30 min (03 §4.4). With no search (the app restarted on this page) it goes back to M22. The map behind the
// three-height sheet is built (B14b, B27). Post my request (M24, B32) opens from the bar, also with no match: one
// create_passenger_request, then the sheet closes and "Request posted" shows over this page; a refusal stays in the sheet.
import type { SearchTrip } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { errorText, type AppError } from '../../../lib/errors';
import { searchTripMap, TripRouteMap } from '../../../map';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar, ModalSheet } from '../../../ui';
import { beirutInstant } from '../../publish';
import { useSearchTrips } from '../search-queries';
import { rideFromSearch } from '../saved-search';
import { useAlertMe, type AlertOutcome } from '../useAlertMe';
import { usePostRequest } from '../usePostRequest';
import { currentSearch, rememberResults, type FindSearch } from '../session';
import { FindTopBar } from '../components/FindTopBar';
import { PostRequestSheet } from './PostRequestSheet';
import { SavedResults } from './SavedResults';
import {
  SearchResultsScreen,
  type SearchResult,
  type SearchResultsState,
} from './SearchResultsScreen';

const REF = 'M23';
const REF_POST = 'M24';
/** 03 §4.4: the time fit, ± 30 min around the asked time. */
const FIT_MS = 30 * 60 * 1000;

export function ResultsRoute() {
  const { saved } = useLocalSearchParams<{ saved?: string }>();
  if (typeof saved === 'string') {
    return (
      <SavedResults key={saved} id={saved}>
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
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [sheetHeight, setSheetHeight] = useState(0);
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

  const asked = beirutInstant(search.query.localDate, search.query.localTime);
  let state: SearchResultsState;
  if (query.status === 'loading') {
    state = { status: 'loading' };
  } else if (query.status === 'error') {
    const shown = errorText(query.error, REF);
    state = { status: 'error', message: t(shown.key, shown.params), retrying: query.retrying };
  } else {
    const results = query.trips.map(toResult).filter((row) => row !== null);
    state = { status: 'ready', results };
  }

  // The map behind the results (JD1): the best match's line (the first row shown) and my searched point.
  const trips = query.status === 'ready' ? query.trips : null;
  const map = useMemo(
    () =>
      trips === null
        ? null
        : searchTripMap(
            trips,
            trips.map(toResult).find((row) => row !== null)?.tripId ?? null,
            search.campus.code,
            search.place,
          ),
    [trips, search],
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
      <FindTopBar onBack={() => router.back()} />
      {map === null ? null : (
        <View style={{ flex: 1 }}>
          <TripRouteMap data={map} sheetHeight={sheetHeight} />
        </View>
      )}
      <SearchResultsScreen
        campus={search.campus}
        direction={search.query.direction}
        timeWindow={{
          from: new Date(asked.getTime() - FIT_MS),
          to: new Date(asked.getTime() + FIT_MS),
        }}
        state={state}
        onOpenTrip={(tripId) => router.push({ pathname: '/trip/[tripId]', params: { tripId } })}
        onOpenDriver={(tripId) =>
          router.push({ pathname: '/trip/[tripId]', params: { tripId, show: 'driver' } })
        }
        onRetry={retry}
        onHelp={() => router.push('/help')}
        onSheetHeight={setSheetHeight}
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
    </View>
  );
}

/** How "Alert me" ended; saved, it says which rides it will tell about (narrower than the page to a campus). */
function alertText(t: TFunction, outcome: AlertOutcome, search: FindSearch): string {
  if (outcome === 'limit') return t(tk('find.alert.limit'));
  if (outcome === 'failed') return t(tk('find.alert.failed'));
  const { direction, windowStart, windowEnd } = rideFromSearch(search);
  return direction === 'to_campus'
    ? t(tk('find.alert.saved.to'), { time: windowEnd })
    : t(tk('find.alert.saved.from'), { from: windowStart, to: windowEnd });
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
  return errorText(error, REF_POST);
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
