// M26 for the trip's driver, wired (B28 part 4; B36 part 4c; B32 M28-P5): the driver's sheet, whose requests row opens the
// Requests tab, whose Find passengers row opens M28 (`trip/[tripId]/passengers`), whose Edit trip row opens M30 (`trip/[tripId]/edit`), and whose Cancel trip row opens M31's sheet
// over the trip (S0-67, S0-110). The sheet reads the server's terms each time it opens; Cancel trip sends
// cancel_trip with the reason and the acknowledgement of the terms shown (ackLate = counts_as_late), then closes
// and the trip is read again (its Cancelled strip shows). A refusal stays in the sheet; when the terms changed
// under it (late_fee_not_acknowledged: the cancel became late since they were read) they are read again, so the
// late line and the reason show. On a weekly trip that has not left, the sheet asks the scope (S0-111); "from now
// on" sends end_trip_series (B29), whose late refusal may be about another of its trips.
import type { DriverTrip } from '@cousj/api-client';
import { useRouter } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText, type ErrorText } from '../../../lib/errors';
import { formatDate, formatWeekdays } from '../../../lib/time';
import { driverTripMap, TripRouteMap } from '../../../map';
import { useAppTheme } from '../../../theme/theme';
import { useTopOffset } from '../../../ui/RibbonFrame';
import {
  useBookingCancelTerms,
  useCancelTerms,
  useCancelTrip,
  useEndSeries,
  useRemovePassenger,
  useTripSeries,
} from '../trip-writes';
import { DriverCancelSheet, type CancelScope } from './DriverCancelSheet';
import { DriverTripSheet } from './DriverTripSheet';
import { opensTripDay } from '../../home/trip-day-entry';
import { useNow } from '../useNow';

const REF = 'M31';
/** The refusal that means the terms shown are no longer the server's (cancel_trip, B36 part 1). */
const TERMS_CHANGED = 'late_fee_not_acknowledged';

export interface DriverTripPageProps {
  trip: DriverTrip;
  now: Date;
  /** Reads the trip again (after a cancel). */
  onChanged: () => void;
  /** A refusal that says the page is out of date: it is read again, and nothing was saved. */
  onClosed: () => void;
  notice?: ReactNode;
}

export function DriverTripPage({ trip, now, onChanged, onClosed, notice }: DriverTripPageProps) {
  const router = useRouter();
  const theme = useAppTheme();
  const { top, bottom } = useSafeAreaInsets();
  const ribbon = useTopOffset();
  const { height: windowHeight } = useSafeAreaFrame();
  // The page starts under the environment ribbon; the sheet may not grow under the status bar and the round Back (a touch
  // target high) that floats over the page's top corner.
  const maxHeight =
    windowHeight - ribbon - top - theme.space['2'] - theme.size.touchMin - theme.space['2'];
  const { t } = useTranslation();
  const [cancelling, setCancelling] = useState(false);
  const [refusal, setRefusal] = useState<ErrorText | null>(null);
  const [sheetHeight, setSheetHeight] = useState(0);
  const map = useMemo(() => driverTripMap(trip), [trip]);
  // The page may stay open while T-60 passes: the clock ticks, and a newer render's `now` wins.
  const clock = useNow();
  const tripDayOpen = opensTripDay(
    { side: 'driving', status: trip.status, tripStatus: trip.status, departsAt: trip.departureAt },
    clock > now ? clock : now,
  );
  const terms = useCancelTerms(trip.id, cancelling);
  const cancelTrip = useCancelTrip();
  const endSeries = useEndSeries();
  const series = useTripSeries(trip.id, cancelling);
  const [scope, setScope] = useState<CancelScope>('occurrence');
  const [seriesLate, setSeriesLate] = useState(false);
  const weekdays = formatWeekdays(series?.weekdays ?? null);
  const departsAt = new Date(trip.departureAt);
  // end_trip_series cancels the trips still to leave, so the choice is offered only while this one is: against the
  // time the sheet opened too, since `now` is from the page's last render.
  const [openedAt, setOpenedAt] = useState(now);
  const hasLeft = (at: Date) => departsAt <= at;
  const weekly =
    series === null ||
    series.status === 'ended' ||
    weekdays === null ||
    hasLeft(now) ||
    hasLeft(openedAt)
      ? undefined
      : {
          date: formatDate(departsAt),
          weekdays,
          scope,
          onScope: (next: CancelScope) => {
            setRefusal(null);
            setScope(next);
          },
        };
  const [removing, setRemoving] = useState<{ bookingId: string; name: string } | null>(null);
  const [removeRefusal, setRemoveRefusal] = useState<ErrorText | null>(null);
  // The seat stays after the sheet closes, so the sheet keeps its wording while it slides out.
  const [removeOpen, setRemoveOpen] = useState(false);
  const removeTerms = useBookingCancelTerms(removing?.bookingId ?? '', removeOpen);
  const removePassenger = useRemovePassenger();

  const onConfirm = (reason: {
    reasonCode: Parameters<typeof cancelTrip.cancel>[0]['reasonCode'];
    reasonText: string;
  }) => {
    if (terms.query.status !== 'ready') return;
    setRefusal(null);
    const wholeSeries = weekly?.scope === 'series' && series !== null;
    // It left while the sheet was open: stopping the series would leave this trip running, unsaid.
    const sentAt = new Date();
    if (wholeSeries && hasLeft(sentAt)) {
      setOpenedAt(sentAt);
      setRefusal(errorText({ code: 'invalid_state', params: {} }, REF));
      return;
    }
    const ackLate = terms.query.terms.countsAsLate || (wholeSeries && seriesLate);
    const sent = wholeSeries
      ? endSeries.end({ seriesId: series.id, ...reason, ackLate })
      : cancelTrip.cancel({ tripId: trip.id, ...reason, ackLate });
    void sent.then((result) => {
      if (result === null) return;
      if (result.ok) {
        setCancelling(false);
        onChanged();
        return;
      }
      // Another trip of the series is late: the sheet shows the late line and asks the reason.
      if (wholeSeries && result.error.code === TERMS_CHANGED) {
        setSeriesLate(true);
        terms.refetch();
        return;
      }
      setRefusal(errorText(result.error, REF));
      if (result.error.code === TERMS_CHANGED) terms.refetch();
      // The trip moved on under the page (05 §4.4 `invalid_state`: refetch).
      if (result.error.code === 'invalid_state') onClosed();
    });
  };

  const onRemoveConfirm = (reason: {
    reasonCode: Parameters<typeof removePassenger.remove>[0]['reasonCode'];
    reasonText: string;
  }) => {
    if (removing === null || removeTerms.query.status !== 'ready') return;
    setRemoveRefusal(null);
    void removePassenger
      .remove({
        bookingId: removing.bookingId,
        ...reason,
        ackLate: removeTerms.query.terms.countsAsLate,
      })
      .then((result) => {
        if (result === null) return;
        if (result.ok) {
          setRemoveOpen(false);
          onChanged();
          return;
        }
        setRemoveRefusal(errorText(result.error, REF));
        if (result.error.code === TERMS_CHANGED) removeTerms.refetch();
        if (result.error.code === 'invalid_state') onClosed();
      });
  };

  return (
    <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: theme.colors.surface }}>
      {map === null ? null : <TripRouteMap data={map} sheetHeight={sheetHeight} />}
      <View
        testID="trip.driver.page.sheet"
        // The system's buttons lie over the page's foot, where the sheet's last row (Cancel trip) would be. The
        // padding is inside the measured height, so the map and `maxHeight` count it too.
        style={{
          flexShrink: 1,
          maxHeight,
          paddingBottom: bottom,
          backgroundColor: theme.colors.surface,
          // The board's sheet over the map: rounded top corners (07 §5.1). Drawn only, one height.
          paddingTop: theme.space['2'],
          borderTopStartRadius: theme.radius.xl,
          borderTopEndRadius: theme.radius.xl,
          marginTop: map === null ? 0 : -theme.radius.xl,
          overflow: 'hidden',
        }}
        onLayout={(event) => setSheetHeight(event.nativeEvent.layout.height)}
      >
        <DriverTripSheet
          trip={trip}
          now={now}
          notice={notice}
          onTripDay={
            tripDayOpen
              ? () => router.push({ pathname: '/trip/[tripId]/day', params: { tripId: trip.id } })
              : undefined
          }
          onRequests={() => router.push('/requests')}
          onFindPassengers={() =>
            router.push({ pathname: '/trip/[tripId]/passengers', params: { tripId: trip.id } })
          }
          onEdit={() =>
            router.push({ pathname: '/trip/[tripId]/edit', params: { tripId: trip.id } })
          }
          onCancel={() => {
            setRefusal(null);
            setScope('occurrence');
            setSeriesLate(false);
            setOpenedAt(new Date());
            setCancelling(true);
          }}
          onOpenRider={(userId) =>
            router.push({ pathname: '/person/[userId]', params: { userId } })
          }
          onRemovePassenger={(seat) => {
            setRemoveRefusal(null);
            setRemoving(seat);
            setRemoveOpen(true);
          }}
        />
      </View>
      <DriverCancelSheet
        visible={cancelling}
        terms={terms.query}
        weekly={weekly}
        seriesLate={seriesLate}
        submitting={cancelTrip.submitting || endSeries.submitting}
        error={refusal === null ? undefined : t(refusal.key, refusal.params)}
        onConfirm={onConfirm}
        onKeep={() => setCancelling(false)}
        onRetry={terms.refetch}
      />
      <DriverCancelSheet
        visible={removeOpen}
        passenger={removing?.name}
        terms={removeTerms.query}
        submitting={removePassenger.submitting}
        error={removeRefusal === null ? undefined : t(removeRefusal.key, removeRefusal.params)}
        onConfirm={onRemoveConfirm}
        onKeep={() => setRemoveOpen(false)}
        onRetry={removeTerms.refetch}
      />
    </View>
  );
}
