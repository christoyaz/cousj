// M30 wired for one trip (05 M30, S0-111; §3.2 `(app)/trip/[tripId]/edit.tsx`; B36 part 4c): the driver's Edit
// trip page. It reads get_trip (useTrip) and edits what needs no new route: the seats (SeatStepper, never below
// the seats booked, seats_total - seats_left) and the note (NoteField). The departure ("Leave at"), the promise
// ("At {{campus}} by", to a campus) and the start (from a campus, the end) are shown as they are: changing them
// needs trip-quote's `edit` mode, which comes with B15 (L11). When someone has a seat, the muted line "{{n}}
// passengers will be told and can cancel for free." Save changes, in the bar, runs only once something changed:
// it sends only what changed (the note trimmed, an emptied note as none) with the edit_seq the driver saw, then
// goes back to the trip, which reads itself again. Another edit since (version_conflict) reads the trip again and
// shows the latest version with S-STALE's sentence (05 S-STALE); another refusal shows its sentence in a snackbar
// and the page stays. A trip that is not the caller's to edit (not the driver, or no longer scheduled) says so,
// with Back. The weekly trip's scope (S0-111) comes with B29.
import type { DriverTrip } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText, type ErrorText } from '../../../lib/errors';
import { formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import {
  ActionBar,
  AppIconButton,
  AppSnackbar,
  AppText,
  EmptyState,
  ErrorState,
  NoteField,
  SeatStepper,
  SEATS_MIN,
  StatusStrip,
} from '../../../ui';
import { hiddenFromAccessibility } from '../../../ui/state';
import { useUpdateTrip, type SeatsNotePatch } from '../trip-writes';
import { useTrip } from '../useTrip';

/** S-STALE's words promise the latest version: not said while the page could not be read again. */
const CONFLICT = 'errors.version_conflict';
const REF = 'M30';

interface Form {
  /** The trip version the form was filled from. */
  editSeq: number;
  seats: number;
  note: string;
}

const formOf = (trip: DriverTrip): Form => ({
  editSeq: trip.editSeq,
  seats: trip.seatsTotal,
  note: trip.notes ?? '',
});

/** Only what changed; an emptied note is none. */
function patchOf(trip: DriverTrip, form: Form): SeatsNotePatch {
  const note = form.note.trim();
  return {
    ...(form.seats === trip.seatsTotal ? {} : { seatsTotal: form.seats }),
    ...(note === (trip.notes ?? '') ? {} : { notes: note === '' ? null : note }),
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
  const { query, refetch, stale } = useTrip(tripId, { keepOnFailure: true });
  const save = useUpdateTrip();
  const [form, setForm] = useState<Form | null>(null);
  const [notice, setNotice] = useState<ErrorText | null>(null);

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

  const onSave = () => {
    if (!changed) return;
    setNotice(null);
    void save.update({ tripId: trip.id, expectedEditSeq: trip.editSeq, patch }).then((result) => {
      if (result === null) return;
      if (result.ok) {
        back();
        return;
      }
      if (result.error.code === 'version_conflict') refetch();
      setNotice(errorText(result.error, REF));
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
        {stale ? (
          <StatusStrip
            kind="error"
            text={t('states.refreshFailed')}
            onPress={refetch}
            action="retry"
            testID="trip.edit.stale"
          />
        ) : null}
        <ShownRow name={t('trip.edit.leaveAt')} value={formatTime(new Date(trip.departureAt))} />
        {trip.direction === 'to_campus' && trip.latestArrivalAt !== null ? (
          <ShownRow
            name={t('trip.edit.arriveBy', { campusCode: trip.campus.code })}
            value={formatTime(new Date(trip.latestArrivalAt))}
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
            onChange={(seats) => setForm({ ...shown, seats })}
            testID="trip.edit.seats"
          />
        </View>
        <NoteField
          label={t('trip.edit.note')}
          value={shown.note}
          onChangeText={(note) => setForm({ ...shown, note })}
          readOnly={save.submitting}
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
          loading: save.submitting,
        }}
        testID="trip.edit.action"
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
        {stale && notice?.key === CONFLICT ? null : (
          <AppSnackbar
            visible={notice !== null}
            message={notice === null ? '' : t(notice.key, notice.params)}
            onDismiss={() => setNotice(null)}
            testID="trip.edit.refusal"
          />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
