// M30 wired for one trip (05 M30, S0-111; §3.2 `(app)/trip/[tripId]/edit.tsx`; B36 part 4c, DS-09): the driver's
// Edit trip page. It reads get_trip (useTrip) and edits the seats (SeatStepper, never below the seats booked,
// seats_total - seats_left), the note (NoteField), the departure ("Leave at") and, to a campus, the promise ("At
// {{campus}} by") as Beirut times on the trip's day (TimeField). The start (from a campus, the end) is shown as it
// is: the pin is not moved here. A time that changed is quoted first (trip-quote's `edit` mode, useEditQuote); the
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
import type { DriverTrip } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText, type ErrorText } from '../../../lib/errors';
import { formatDate, formatTime, formatWeekdays } from '../../../lib/time';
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
  NoteField,
  SeatStepper,
  SEATS_MIN,
  TimeField,
} from '../../../ui';
import { hiddenFromAccessibility } from '../../../ui/state';
import {
  useEditQuote,
  useTripSeries,
  useUpdateSeries,
  useUpdateTrip,
  type EditPatch,
} from '../trip-writes';
import { useTrip } from '../useTrip';
import { EditScope, type EditScopeValue } from './EditScope';

const REF = 'M30';

interface Form {
  /** The trip version the form was filled from. */
  editSeq: number;
  seats: number;
  note: string;
  /** Beirut "HH:MM" on the trip's day. */
  leaveAt: string;
  /** The promise, "" from a campus. */
  arriveBy: string;
}

const formOf = (trip: DriverTrip): Form => ({
  editSeq: trip.editSeq,
  seats: trip.seatsTotal,
  note: trip.notes ?? '',
  leaveAt: formatTime(new Date(trip.departureAt)),
  arriveBy: trip.latestArrivalAt === null ? '' : formatTime(new Date(trip.latestArrivalAt)),
});

/** Only what changed; an emptied note is none; a time is its Beirut instant on the trip's day. */
function patchOf(trip: DriverTrip, form: Form): EditPatch {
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
  };
}

/** "Every Monday": the same changes as the series keeps them, its times as the Beirut clock times typed. */
function seriesPatchOf(patch: EditPatch, form: Form) {
  return {
    ...(patch.seatsTotal === undefined ? {} : { seatsTotal: patch.seatsTotal }),
    ...(patch.notes === undefined ? {} : { notes: patch.notes }),
    ...(patch.departureAt === undefined ? {} : { departureTime: form.leaveAt }),
    ...(patch.latestArrivalAt === undefined ? {} : { latestArrivalTime: form.arriveBy }),
  };
}

/** The refusals that mean the trip is not as the driver saw it (05 S-STALE): read it again. */
const STALE = new Set(['version_conflict', 'route_changed', 'quote_expired', 'invalid_state']);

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
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const { tripId = '' } = useLocalSearchParams<{ tripId?: string }>();
  const { query, refetch } = useTrip(tripId);
  const save = useUpdateTrip();
  const editQuote = useEditQuote();
  const saveSeries = useUpdateSeries();
  const [seriesAttempt, setSeriesAttempt] = useState(0);
  const series = useTripSeries(tripId, true, seriesAttempt);
  const [scope, setScope] = useState<EditScopeValue>('occurrence');
  // The series' version after a save here, until it is read again.
  const [savedSeries, setSavedSeries] = useState<{ attempt: number; editSeq: number } | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [notice, setNotice] = useState<ErrorText | null>(null);
  const [late, setLate] = useState<LateRisk | null>(null);

  const trip =
    query.status === 'ready' &&
    query.trip.relation === 'driver' &&
    query.trip.status === 'scheduled'
      ? query.trip
      : null;
  // The form follows the trip's version: a newer trip (after S-STALE) fills it again.
  const shown =
    trip === null ? null : form !== null && form.editSeq === trip.editSeq ? form : formOf(trip);

  const back = () => router.back();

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
      </View>
    );
  }

  const booked = trip.seatsTotal - trip.seatsLeft;
  const patch = patchOf(trip, shown);
  const changed = Object.keys(patch).length > 0;
  const seatsLabel = t('trip.edit.seats');
  const end =
    trip.stops.find(
      (stop) => stop.kind === (trip.direction === 'to_campus' ? 'origin' : 'destination'),
    ) ?? null;

  const day = beirutDate(new Date(trip.departureAt));
  const arriveStart =
    shown.arriveBy === ''
      ? new Date(trip.latestArrivalAt ?? trip.departureAt)
      : beirutInstant(day, shown.arriveBy);
  const timeChanged = patch.departureAt !== undefined || patch.latestArrivalAt !== undefined;
  const busy = save.submitting || saveSeries.submitting || editQuote.quoting;
  const weekdays = formatWeekdays(series?.weekdays ?? null);
  const weekly = series !== null && series.status !== 'ended' && weekdays !== null ? series : null;
  // What was quoted is what is sent: while a quote or an update is out, the fields do not take a change.
  const edit = (next: Form) => {
    if (!busy) setForm(next);
  };
  // A trip that changed under the driver (S-STALE, 05): read it again, whichever call found out.
  const stale = (code: string) => {
    if (STALE.has(code)) refetch();
  };

  /** The series first, when every week is chosen. True when this trip may be sent. */
  const sendSeries = async (): Promise<boolean> => {
    if (weekly === null || scope !== 'series') return true;
    const result = await saveSeries.update({
      seriesId: weekly.id,
      expectedEditSeq:
        savedSeries?.attempt === seriesAttempt ? savedSeries.editSeq : weekly.editSeq,
      patch: seriesPatchOf(patch, shown),
    });
    if (result === null) return false;
    if (result.ok) {
      setSavedSeries({ attempt: seriesAttempt, editSeq: result.editSeq });
      return true;
    }
    if (STALE.has(result.error.code)) setSeriesAttempt((count) => count + 1);
    setNotice(errorText(result.error, REF));
    return false;
  };

  /** update_trip with what changed; a refusal is told, a stale trip is read again, an update goes back. */
  const sendTrip = (quoteId: string | undefined, ackLateRisk: boolean) =>
    save
      .update({
        tripId: trip.id,
        expectedEditSeq: trip.editSeq,
        patch,
        ...(quoteId === undefined ? {} : { routeQuoteId: quoteId }),
        ackLateRisk,
      })
      .then((result) => {
        if (result === null) return;
        if (result.ok) {
          back();
          return;
        }
        stale(result.error.code);
        setNotice(errorText(result.error, REF));
      });
  const send = (quoteId: string | undefined, ackLateRisk: boolean) =>
    sendSeries().then((go) => (go ? sendTrip(quoteId, ackLateRisk) : undefined));

  const onSave = () => {
    if (!changed) return;
    setNotice(null);
    if (!timeChanged) {
      void send(undefined, false);
      return;
    }
    // A time moves the whole route: the server's quote of the departure (the one as it is for a promise alone).
    void editQuote
      .quote({
        tripId: trip.id,
        departureAt: patch.departureAt ?? new Date(trip.departureAt),
      })
      .then((answer) => {
        if (answer === null) return;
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
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
      testID="trip.edit"
    >
      <TopBar onBack={back} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: tokens.layout.gutter, gap: theme.space['3'] }}
      >
        {weekly === null || weekdays === null ? null : (
          <EditScope
            date={formatDate(new Date(trip.departureAt))}
            weekdays={weekdays}
            scope={scope}
            onScope={(next) => {
              if (!busy) setScope(next);
            }}
            disabled={busy}
          />
        )}
        <TimeField
          label={t('trip.edit.leaveAt')}
          value={shown.leaveAt}
          pickerStart={beirutInstant(day, shown.leaveAt)}
          onChange={(leaveAt) => edit({ ...shown, leaveAt })}
          testID="trip.edit.leave-at"
        />
        {trip.direction === 'to_campus' && trip.latestArrivalAt !== null ? (
          <TimeField
            label={t('trip.edit.arriveBy', { campusCode: trip.campus.code })}
            value={shown.arriveBy}
            pickerStart={arriveStart}
            onChange={(arriveBy) => edit({ ...shown, arriveBy })}
            testID="trip.edit.arrive-by"
          />
        ) : null}
        {end === null ? null : (
          <ShownRow
            name={trip.direction === 'to_campus' ? t('trip.edit.start') : t('trip.edit.end')}
            value={end.label}
          />
        )}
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
          readOnly={busy}
          testID="trip.edit.note"
        />
        {booked > 0 ? (
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('trip.edit.told', { count: booked })}
          </AppText>
        ) : null}
      </ScrollView>
      <ActionBar
        primary={{
          label: t('trip.edit.save'),
          onPress: onSave,
          disabled: !changed,
          loading: busy,
        }}
        testID="trip.edit.action"
      />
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
      {/* The snackbar sits above the bottom inset, over the page. */}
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
        <AppSnackbar
          visible={notice !== null}
          message={notice === null ? '' : t(notice.key, notice.params)}
          onDismiss={() => setNotice(null)}
          testID="trip.edit.refusal"
        />
      </View>
    </KeyboardAvoidingView>
  );
}
