// M30 wired for one trip (05 M30, S0-111; §3.2 `(app)/trip/[tripId]/edit.tsx`; B36 part 4c, DS-09): the driver's
// Edit trip page. It reads get_trip (useTrip) and edits the seats (SeatStepper, never below the seats booked,
// seats_total - seats_left), the note (NoteField), the departure ("Leave at") and, to a campus, the promise ("At
// {{campus}} by") as Beirut times on the trip's day (TimeField), and the trip's point, the start to a campus or the
// end from it, which opens the map (M17, B36 pin edit): the point it hands back when this page is shown again is
// quoted and sent with its label, for this day alone (a series has no point). A time or a point that changed is
// quoted first (trip-quote's `edit` mode, useEditQuote); the
// quote's own arrival is judged against the promise as it will stand after the save (the quote's flag is against
// the old one), and a campus arrival after it asks "Save anyway?" (03 §3.8 step 5) before update_trip is sent with
// the quote and the acknowledgement. When someone has a seat, the muted line "{{n}} passengers will be told and
// can cancel for free." Save changes, in the bar, runs only once something changed: it sends only what changed
// (the note trimmed, an emptied note as none) with the edit_seq the driver saw, then goes back to the trip, which
// reads itself again. Another edit since (version_conflict) reads the trip again and shows the latest version with
// S-STALE's sentence (05 S-STALE); another refusal, a refused quote included, shows its sentence in a snackbar and
// the page stays, the next Save asking for a new quote. A trip that is not the caller's to edit (not the driver,
// or no longer scheduled) says so, with Back. On a weekly trip the page starts with the scope (S0-111): "Only Mon
// 5 Jan", or "Every Monday", which sends the change to the series (update_trip_series) just before this trip's own
// update_trip; a series refused leaves the trip alone, and the version it answers is kept for a second Save.
import type { DriverTrip, SeriesPatch, TripSeries } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText, type ErrorText } from '../../../lib/errors';
import { takePinResult, type PinPurpose } from '../../../lib/pin-result';
import { formatDate, formatTime, formatWeekdays } from '../../../lib/time';
import { setPinStart } from '../../pin/pin-start';
import { beirutDate, beirutInstant } from '../../publish/when';
import { useAppTheme } from '../../../theme/theme';
import {
  ActionBar,
  AppIconButton,
  AppSnackbar,
  AppText,
  ConfirmSheet,
  EmptyState,
  ErrorState,
  ListRow,
  NoteField,
  SeatStepper,
  SEATS_MIN,
  StatusStrip,
  TimeField,
} from '../../../ui';
import { useTopOffset } from '../../../ui/RibbonFrame';
import { hiddenFromAccessibility } from '../../../ui/state';
import {
  useEditQuote,
  useTripCarId,
  useTripSeries,
  useUpdateSeries,
  useUpdateTrip,
  type EditPatch,
} from '../trip-writes';
import { useFeatureFlag } from '../../../lib/feature-flags';
import { EditCar } from './EditCar';
import { LOCAL_TIME_WINDOW, outsideWindow } from '../../publish';
import { useTrip } from '../useTrip';
import { EditScope, type EditScopeValue } from './EditScope';

/** S-STALE's words promise the latest version: not said while the page could not be read again. */
const CONFLICT = 'errors.version_conflict';
const REF = 'M30';

/** The snackbar's sentence: a refusal, or what happened to the weekly trip. */
type Notice =
  | ErrorText
  | {
      key:
        | 'trip.edit.scope.series.gone'
        | 'trip.edit.scope.series.changed'
        | 'trip.edit.scope.series.unread'
        | 'trip.edit.scope.series.unsure';
      params?: undefined;
    };

/** The point M17 handed back, at five decimals like every pin the server reads, with its label. */
interface PickedPin {
  lat: number;
  lng: number;
  label: string;
}

const round5 = (value: number) => Math.round(value * 1e5) / 1e5;

/** The distance in metres between two points a few kilometres apart (the server's own rule for "not moved" is 1 m). */
function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const north = (b.lat - a.lat) * 111_320;
  const east = (b.lng - a.lng) * 111_320 * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot(north, east);
}

interface Form {
  /** The trip version the form was filled from. */
  editSeq: number;
  seats: number;
  note: string;
  /** Beirut "HH:MM" on the trip's day. */
  leaveAt: string;
  /** The promise, "" from a campus. */
  arriveBy: string;
  /** X1: the car chosen here; none until the driver chooses one. */
  vehicleId?: string;
}

const formOf = (trip: DriverTrip): Form => ({
  editSeq: trip.editSeq,
  seats: trip.seatsTotal,
  note: trip.notes ?? '',
  leaveAt: formatTime(new Date(trip.departureAt)),
  arriveBy: trip.latestArrivalAt === null ? '' : formatTime(new Date(trip.latestArrivalAt)),
});

/** Only what changed; an emptied note is none; a time is its Beirut instant on the trip's day. */
function patchOf(
  trip: DriverTrip,
  form: Form,
  car: string | null | undefined,
  pin: PickedPin | undefined,
): EditPatch {
  const note = form.note.trim();
  const day = beirutDate(new Date(trip.departureAt));
  const was = formOf(trip);
  return {
    ...(form.seats === trip.seatsTotal ? {} : { seatsTotal: form.seats }),
    ...(note === (trip.notes ?? '') ? {} : { notes: note === '' ? null : note }),
    ...(form.leaveAt === was.leaveAt ? {} : { departureAt: beirutInstant(day, form.leaveAt) }),
    ...(form.arriveBy === was.arriveBy || form.arriveBy === ''
      ? {}
      : { latestArrivalAt: beirutInstant(day, form.arriveBy) }),
    ...(car === undefined || form.vehicleId === undefined || form.vehicleId === car
      ? {}
      : { vehicleId: form.vehicleId }),
    ...(pin === undefined ? {} : { pin }),
  };
}

/**
 * "Every Monday": what the page shows against what the series makes, so this day's own differences go to every week
 * too. Times are the Beirut clock times on screen. A value sent with its answer lost is sent again as shown: the
 * series may hold it even where the page's last read says otherwise.
 */
function seriesPatchOf(
  series: TripSeries,
  form: Form,
  unsure: ReadonlySet<string>,
  car: string | null | undefined,
): SeriesPatch {
  const note = form.note.trim();
  const shownCar = car === undefined ? null : (form.vehicleId ?? car);
  const differs = (key: keyof SeriesPatch, changed: boolean) => changed || unsure.has(key);
  return {
    ...(differs('seatsTotal', form.seats !== series.seatsTotal) ? { seatsTotal: form.seats } : {}),
    ...(differs('notes', note !== (series.notes ?? ''))
      ? { notes: note === '' ? null : note }
      : {}),
    ...(differs('departureTime', form.leaveAt !== series.departureTime)
      ? { departureTime: form.leaveAt }
      : {}),
    ...(form.arriveBy !== '' &&
    differs('latestArrivalTime', form.arriveBy !== series.latestArrivalTime)
      ? { latestArrivalTime: form.arriveBy }
      : {}),
    ...(shownCar !== null && differs('vehicleId', shownCar !== series.vehicleId)
      ? { vehicleId: shownCar }
      : {}),
  };
}

/** The refusals that mean the trip is not as the driver saw it (05 S-STALE): read it again. */
const STALE = new Set(['version_conflict', 'route_changed', 'quote_expired', 'invalid_state']);

/** The failures that say nothing of whether the server took the save (05 §4.4): the same save is sent again. */
const LOST = new Set(['network', 'timeout', 'unknown']);

/** What the "Save anyway?" sheet is told: the campus arrival after the promise it would stand against. */
interface LateRisk {
  quoteId: string;
  arrival: Date;
  promise: Date;
  minutes: number;
}

/** The driver's quote against the promise after the save (03 §3.8 step 5): late when the campus arrival is after it. */
function lateRiskOf(
  trip: DriverTrip,
  patch: EditPatch,
  quote: { quoteId: string; campusEtaAt: string | null },
): LateRisk | null {
  const promise =
    patch.latestArrivalAt ??
    (trip.latestArrivalAt === null ? null : new Date(trip.latestArrivalAt));
  if (promise === null || quote.campusEtaAt === null) return null;
  const arrival = new Date(quote.campusEtaAt);
  if (arrival.getTime() <= promise.getTime()) return null;
  return {
    quoteId: quote.quoteId,
    arrival,
    promise,
    minutes: Math.ceil((arrival.getTime() - promise.getTime()) / 60_000),
  };
}

function TopBar({ onBack }: { onBack: () => void }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  const ios = Platform.OS === 'ios';
  // As the publish steps' top bar draws it (PublishTopBar; 07's AppTopBar is not built yet).
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space['2'],
        paddingTop: top,
        paddingStart: ios ? tokens.layout.gutter : theme.space['1'],
        paddingEnd: tokens.layout.gutter,
        minHeight: top + theme.size.touchMin,
      }}
    >
      <AppIconButton
        icon="back"
        color={ios ? 'onSurface' : 'primary'}
        outlined={ios}
        accessibilityLabel={t('common.back.a11y')}
        onPress={onBack}
        testID="trip.edit.back"
      />
      <AppText
        role="screenTitle"
        accessibilityRole="header"
        style={{
          flex: 1,
          color: ios ? theme.colors.onSurface : theme.colors.primary,
          textAlign: ios ? 'center' : 'auto',
        }}
      >
        {t('trip.edit.title')}
      </AppText>
    </View>
  );
}

/** A value shown, not edited: its name over its value, read as one element. */
function ShownRow({ name, value }: { name: string; value: string }) {
  const theme = useAppTheme();
  return (
    <View accessible style={{ minHeight: tokens.layout.listRowTwoLine, justifyContent: 'center' }}>
      <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
        {name}
      </AppText>
      <AppText role="body" style={{ color: theme.colors.onSurface }}>
        {value}
      </AppText>
    </View>
  );
}

export function EditTripRoute() {
  const router = useRouter();
  const topOffset = useTopOffset();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const { tripId = '' } = useLocalSearchParams<{ tripId?: string }>();
  const { query, refetch, stale: unread } = useTrip(tripId, { keepOnFailure: true });
  const save = useUpdateTrip();
  const editQuote = useEditQuote();
  const saveSeries = useUpdateSeries();
  const [seriesAttempt, setSeriesAttempt] = useState(0);
  const read = useTripSeries(tripId, true, seriesAttempt);
  // The last series read, or the one a save here left, stays while it is read again, so the choice never
  // disappears under the driver's finger.
  const [series, setSeries] = useState<TripSeries | null>(null);
  const [seenRead, setSeenRead] = useState<TripSeries | null>(null);
  if (read !== null && read !== seenRead) {
    setSeenRead(read);
    // A read that was out before a save here answers with the older version: the saved one stays.
    if (series === null || read.editSeq >= series.editSeq) setSeries(read);
  }
  const carFlag = useFeatureFlag('vehicles').state;
  const [carsShown, setCarsShown] = useState(false);
  const [scope, setScope] = useState<EditScopeValue>('occurrence');
  const [form, setForm] = useState<Form | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  // The series was written and then this day was refused: the snackbar has to say both.
  // 'unsure': this day's answer was lost, so it may have been saved too.
  const [seriesKept, setSeriesKept] = useState<false | 'refused' | 'unsure'>(false);
  // The series values sent with no answer back.
  const [unsure, setUnsure] = useState<ReadonlySet<string>>(new Set());
  const [late, setLate] = useState<LateRisk | null>(null);
  // The trip this page opened the map for: only then is a point taken (the hand-back carries no trip).
  const opened = useRef<{ tripId: string } | null>(null);
  // The point M17 handed back, for the version of the trip it was picked on (a newer version fills the page again).
  const [picked, setPicked] = useState<{ editSeq: number; pin: PickedPin } | null>(null);
  // The save whose answer was lost (network, timeout): asked again unchanged, it is the same save, so the quote and
  // the key are reused (05 §7.3 "retries reuse it"; the server's edit_seq check would otherwise answer the driver's
  // own first save with "this trip changed").
  const lost = useRef<{ asked: string; quoteId: string; ack: boolean } | null>(null);

  const trip =
    query.status === 'ready' &&
    query.trip.relation === 'driver' &&
    query.trip.status === 'scheduled'
      ? query.trip
      : null;
  const tripCar = useTripCarId(tripId, carFlag === 'on' && trip !== null ? trip.editSeq : null);
  // The version on screen now, for an answer that comes after the trip was read again.
  const latestSeq = useRef<number | null>(null);
  useEffect(() => {
    latestSeq.current = trip?.editSeq ?? null;
  }, [trip?.editSeq]);
  const direction = trip?.direction ?? null;
  const seqNow = trip?.editSeq ?? null;
  // M17's hand-back is taken each time this page is shown again; a point for the other direction is dropped.
  useFocusEffect(
    useCallback(() => {
      // Both purposes are always emptied, so a point left by a page that could not take it never fills another trip.
      const departure = takePinResult('departure');
      const destination = takePinResult('destination');
      const asked = opened.current;
      opened.current = null;
      if (direction === null || seqNow === null || asked === null || asked.tripId !== tripId)
        return;
      const point = direction === 'to_campus' ? departure : destination;
      if (point !== null) {
        setPicked({
          editSeq: seqNow,
          pin: { lat: round5(point.lat), lng: round5(point.lng), label: point.label },
        });
      }
    }, [direction, seqNow, tripId]),
  );
  // A newer version of the trip fills the page again, so nothing chosen for the old one still applies: the choice
  // is back on this day alone, and a "Save anyway?" judged on the old version closes unsent.
  const [seenSeq, setSeenSeq] = useState<number | null>(null);
  if (trip !== null && trip.editSeq !== seenSeq) {
    setSeenSeq(trip.editSeq);
    if (seenSeq !== null) {
      // Whoever changed the trip may have changed every week with it.
      setSeriesAttempt((count) => count + 1);
      setScope('occurrence');
      if (late !== null && !save.submitting && !saveSeries.submitting) {
        setLate(null);
        setNotice(errorText({ code: 'version_conflict' }, REF));
      }
    }
  }
  // The form follows the trip's version: a newer trip (after S-STALE) fills it again.
  const shown =
    trip === null ? null : form !== null && form.editSeq === trip.editSeq ? form : formOf(trip);

  const back = () => router.back();

  // The snackbar sits above the bottom inset, over the page.
  const snackbar = (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        top: theme.space['0'],
        start: theme.space['0'],
        end: theme.space['0'],
        bottom,
      }}
    >
      {unread && notice?.key === CONFLICT && !seriesKept ? null : (
        <AppSnackbar
          visible={notice !== null}
          message={
            notice === null
              ? ''
              : seriesKept
                ? t(
                    seriesKept === 'unsure'
                      ? tk('trip.edit.scope.series.keptUnsure')
                      : tk('trip.edit.scope.series.kept'),
                    {
                      reason:
                        // The page could not be read again, so no "latest version" is promised.
                        unread && notice.key === CONFLICT
                          ? t('states.refreshFailed')
                          : t(notice.key, notice.params ?? {}),
                    },
                  )
                : t(notice.key, notice.params ?? {})
          }
          onDismiss={() => setNotice(null)}
          testID="trip.edit.refusal"
        />
      )}
    </View>
  );
  // The weeks may be saved while the trip can no longer be shown: that is still said.
  const kept = seriesKept ? snackbar : null;

  if (query.status === 'loading') {
    return <View style={{ flex: 1, backgroundColor: theme.colors.surface }} />;
  }
  if (query.status === 'error') {
    const failure = errorText(query.error, REF);
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <TopBar onBack={back} />
        <ErrorState
          text={t(failure.key, failure.params)}
          onRetry={refetch}
          onHelp={() => router.push('/help')}
          retrying={query.retrying}
          testID="trip.edit.error"
        />
        {kept}
      </View>
    );
  }
  if (trip === null || shown === null) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <TopBar onBack={back} />
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <EmptyState
            icon="status.info"
            text={t('trip.edit.unavailable')}
            testID="trip.edit.unavailable"
          />
        </View>
        {kept}
      </View>
    );
  }

  const booked = trip.seatsTotal - trip.seatsLeft;
  // The car is sent only while the extra is on and the driver's cars are on screen.
  const car = carFlag === 'on' && carsShown ? tripCar : undefined;
  const end =
    trip.stops.find(
      (stop) => stop.kind === (trip.direction === 'to_campus' ? 'origin' : 'destination'),
    ) ?? null;
  const endPoint = end?.point ?? null;
  // The point picked on this version, unless it is the stop's own point again.
  const pin =
    picked === null ||
    picked.editSeq !== trip.editSeq ||
    (endPoint !== null && metresBetween(endPoint, picked.pin) <= 1)
      ? undefined
      : picked.pin;
  const patch = patchOf(trip, shown, car, pin);
  const tripChanged = Object.keys(patch).length > 0;
  const seatsLabel = t('trip.edit.seats');
  const day = beirutDate(new Date(trip.departureAt));
  const arriveStart =
    shown.arriveBy === ''
      ? new Date(trip.latestArrivalAt ?? trip.departureAt)
      : beirutInstant(day, shown.arriveBy);
  // A time or a point moves the route: the server's quote first.
  const timeChanged =
    patch.departureAt !== undefined ||
    patch.latestArrivalAt !== undefined ||
    patch.pin !== undefined;
  // 03 DL-6: a time outside the window is refused by the server, so it is said at its field and not sent.
  const windowError = (at: Date | undefined) =>
    at !== undefined && outsideWindow(at, LOCAL_TIME_WINDOW)
      ? t('publish.time.outsideWindow', LOCAL_TIME_WINDOW)
      : undefined;
  const leaveError = windowError(patch.departureAt);
  const arriveError = windowError(patch.latestArrivalAt ?? undefined);
  const busy = save.submitting || saveSeries.submitting || editQuote.quoting;
  const weekdays = formatWeekdays(series?.weekdays ?? null);
  const weekly = series !== null && series.status !== 'ended' && weekdays !== null ? series : null;
  const seriesPatch =
    scope === 'series' && weekly !== null
      ? seriesPatchOf(weekly, shown, unsure, car)
      : ({} as SeriesPatch);
  const changed = tripChanged || Object.keys(seriesPatch).length > 0;
  // What was quoted is what is sent: while a quote or an update is out, and while "Save anyway?" asks about the
  // quote just judged, the fields do not take a change.
  const edit = (next: Form) => {
    if (!busy && late === null) setForm(next);
  };
  // A trip that changed under the driver (S-STALE, 05): read it again, whichever call found out.
  const stale = (code: string) => {
    if (STALE.has(code)) refetch();
  };

  /**
   * The series first, when every week is chosen. Null: this trip must not be sent. Else whether the series was
   * written, which a refusal of the trip then has to say.
   */
  const sendSeries = async (): Promise<{ wrote: boolean } | null> => {
    if (scope !== 'series') return { wrote: false };
    if (weekly === null) {
      // The series has ended: never save this day alone in its place without saying so.
      setScope('occurrence');
      setNotice({ key: tk('trip.edit.scope.series.gone') });
      return null;
    }
    if (Object.keys(seriesPatch).length === 0) {
      if (read !== null) return { wrote: false };
      // Nothing differs from what was read before: not proof that every week has these values now.
      setSeriesAttempt((count) => count + 1);
      setNotice({ key: tk('trip.edit.scope.series.unread') });
      return null;
    }
    const result = await saveSeries.update({
      seriesId: weekly.id,
      expectedEditSeq: weekly.editSeq,
      patch: seriesPatch,
    });
    if (result === null) return null;
    if (result.ok) {
      const { notes, latestArrivalTime, ...rest } = seriesPatch;
      setSeries({
        ...weekly,
        ...rest,
        ...(notes === undefined ? {} : { notes }),
        ...(latestArrivalTime === undefined ? {} : { latestArrivalTime }),
        editSeq: result.editSeq,
      });
      setUnsure(new Set());
      return { wrote: true };
    }
    const gone = LOST.has(result.error.code);
    if (gone) setUnsure(new Set([...unsure, ...Object.keys(seriesPatch)]));
    if (gone || STALE.has(result.error.code)) setSeriesAttempt((count) => count + 1);
    setNotice(
      gone
        ? { key: tk('trip.edit.scope.series.unsure') }
        : result.error.code === 'version_conflict'
          ? { key: tk('trip.edit.scope.series.changed') }
          : errorText(result.error, REF),
    );
    return null;
  };

  /** update_trip with what changed; a refusal is told, a stale trip is read again, an update goes back. */
  const sendTrip = (quoteId: string | undefined, ackLateRisk: boolean, seriesWritten: boolean) => {
    const asked = JSON.stringify([trip.id, trip.editSeq, patch]);
    return save
      .update({
        tripId: trip.id,
        expectedEditSeq: trip.editSeq,
        patch,
        ...(quoteId === undefined ? {} : { routeQuoteId: quoteId }),
        ackLateRisk,
      })
      .then((result) => {
        if (result === null) return;
        lost.current =
          !result.ok && quoteId !== undefined && LOST.has(result.error.code)
            ? { asked, quoteId, ack: ackLateRisk }
            : null;
        if (result.ok) {
          back();
          return;
        }
        stale(result.error.code);
        setSeriesKept(seriesWritten && (LOST.has(result.error.code) ? 'unsure' : 'refused'));
        // The weeks are saved: what is left is this day's, so a trip read again cannot quietly send its old values
        // back to every week.
        if (seriesWritten) setScope('occurrence');
        setNotice(errorText(result.error, REF));
      });
  };
  const send = (quoteId: string | undefined, ackLateRisk: boolean) =>
    sendSeries().then((sent) => {
      if (sent === null) return undefined;
      // Every week may differ from the series while this day already has the values: nothing more to write.
      if (!tripChanged) {
        back();
        return undefined;
      }
      return sendTrip(quoteId, ackLateRisk, sent.wrote);
    });

  const onSave = () => {
    if (!changed) return;
    setNotice(null);
    setSeriesKept(false);
    if (!timeChanged) {
      void send(undefined, false);
      return;
    }
    if (lost.current?.asked === JSON.stringify([trip.id, trip.editSeq, patch])) {
      void send(lost.current.quoteId, lost.current.ack);
      return;
    }
    // A time moves the whole route: the server's quote of the departure (the one as it is for a promise alone).
    void editQuote
      .quote({
        tripId: trip.id,
        departureAt: patch.departureAt ?? new Date(trip.departureAt),
        ...(patch.pin === undefined ? {} : { pin: { lat: patch.pin.lat, lng: patch.pin.lng } }),
      })
      .then((answer) => {
        if (answer === null) return;
        // The trip was read again meanwhile: this quote belongs to the old page, and nothing of it is sent.
        if (latestSeq.current !== trip.editSeq) {
          setNotice(errorText({ code: 'version_conflict' }, REF));
          return;
        }
        if (!answer.ok) {
          stale(answer.error.code);
          setNotice(errorText(answer.error, REF));
          return;
        }
        const risk = lateRiskOf(trip, patch, answer.quote);
        if (risk === null) void send(answer.quote.quoteId, false);
        else setLate(risk);
      });
  };

  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={topOffset}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
      testID="trip.edit"
    >
      <View
        style={{ flex: 1 }}
        accessibilityElementsHidden={late !== null}
        importantForAccessibility={late !== null ? 'no-hide-descendants' : 'auto'}
      >
        <TopBar onBack={back} />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: tokens.layout.gutter, gap: theme.space['3'] }}
        >
          {unread ? (
            <StatusStrip
              kind="error"
              text={t('states.refreshFailed')}
              onPress={refetch}
              action="retry"
              testID="trip.edit.stale"
            />
          ) : null}
          {weekly === null || weekdays === null ? null : (
            <EditScope
              date={formatDate(new Date(trip.departureAt))}
              weekdays={weekdays}
              scope={scope}
              withCar={car !== undefined && (shown.vehicleId ?? car) !== null}
              onScope={(next) => {
                if (!busy && late === null) setScope(next);
              }}
              disabled={busy}
            />
          )}
          <TimeField
            label={t('trip.edit.leaveAt')}
            value={shown.leaveAt}
            pickerStart={beirutInstant(day, shown.leaveAt)}
            onChange={(leaveAt) => edit({ ...shown, leaveAt })}
            error={leaveError}
            testID="trip.edit.leave-at"
          />
          {trip.direction === 'to_campus' && trip.latestArrivalAt !== null ? (
            <TimeField
              label={t('trip.edit.arriveBy', { campusCode: trip.campus.code })}
              value={shown.arriveBy}
              pickerStart={arriveStart}
              onChange={(arriveBy) => edit({ ...shown, arriveBy })}
              error={arriveError}
              testID="trip.edit.arrive-by"
            />
          ) : null}
          {end === null ? null : endPoint === null ? (
            <ShownRow
              name={trip.direction === 'to_campus' ? t('trip.edit.start') : t('trip.edit.end')}
              value={end.label}
            />
          ) : (
            <View style={{ marginHorizontal: -tokens.layout.gutter }}>
              <ListRow
                overline={
                  trip.direction === 'to_campus' ? t('trip.edit.start') : t('trip.edit.end')
                }
                title={pin?.label ?? end.label}
                accessibilityHint={t('trip.edit.pin.hint')}
                disabled={busy || late !== null}
                onPress={() => {
                  const mine: PinPurpose =
                    trip.direction === 'to_campus' ? 'departure' : 'destination';
                  setPinStart(mine, pin ?? endPoint);
                  opened.current = { tripId: trip.id };
                  router.push({
                    pathname: '/pin',
                    params: { purpose: mine, direction: trip.direction, campus: trip.campus.id },
                  });
                }}
                testID="trip.edit.point"
              />
            </View>
          )}
          {pin !== undefined && scope === 'series' && weekly !== null ? (
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {t('trip.edit.pin.dayOnly')}
            </AppText>
          ) : null}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              minHeight: tokens.layout.listRowOneLine,
              gap: theme.space['3'],
            }}
          >
            <AppText
              role="body"
              {...hiddenFromAccessibility}
              style={{ flex: 1, color: theme.colors.onSurface }}
            >
              {seatsLabel}
            </AppText>
            <SeatStepper
              label={seatsLabel}
              value={shown.seats}
              min={Math.max(SEATS_MIN, booked)}
              onChange={(seats) => edit({ ...shown, seats })}
              testID="trip.edit.seats"
            />
          </View>
          <NoteField
            label={t('trip.edit.note')}
            value={shown.note}
            onChangeText={(note) => edit({ ...shown, note })}
            readOnly={busy || late !== null}
            testID="trip.edit.note"
          />
          {carFlag !== 'on' || tripCar === undefined ? null : (
            <EditCar
              value={shown.vehicleId ?? tripCar}
              onShown={setCarsShown}
              disabled={busy || late !== null}
              onChange={(vehicleId) => edit({ ...shown, vehicleId })}
            />
          )}
          {/* A save of the weekly trip alone tells nobody. */}
          {booked > 0 && (tripChanged || Object.keys(seriesPatch).length === 0) ? (
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {t('trip.edit.told', { count: booked })}
            </AppText>
          ) : null}
        </ScrollView>
        <ActionBar
          primary={{
            label: t('trip.edit.save'),
            onPress: onSave,
            disabled: !changed || leaveError !== undefined || arriveError !== undefined,
            loading: busy,
          }}
          testID="trip.edit.action"
        />
      </View>
      <ConfirmSheet
        visible={late !== null}
        title={t('trip.edit.late.title')}
        body={
          late === null
            ? undefined
            : t('trip.edit.late.body', {
                campus: trip.campus.code,
                time: formatTime(late.arrival),
                minutes: late.minutes,
                promise: formatTime(late.promise),
              })
        }
        confirm={{
          label: t('trip.edit.late.confirm'),
          icon: 'accept',
          busy: save.submitting || saveSeries.submitting,
          onPress: () => {
            if (late !== null) void send(late.quoteId, true).finally(() => setLate(null));
          },
        }}
        cancelLabel={t('common.cancel')}
        onCancel={() => setLate(null)}
        testID="trip.edit.late"
      />
      {snackbar}
    </KeyboardAvoidingView>
  );
}
