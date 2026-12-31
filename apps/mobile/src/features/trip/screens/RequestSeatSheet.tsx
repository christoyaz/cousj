// M27, "Request a seat": the sheet over the trip (05 M27; S0-95, S0-109, S0-160; 03 create_ride_request; B31).
// The title, the driver's full name with the day and the campus in grey, your pickup (its label, the range
// and the minutes it adds for the driver; from a campus your drop-off, whose detail line is not drawn), the
// optional note (200 characters, trimmed when sent), the "Every Monday" switch on a weekly trip, no expiry line, then "Request a seat". While it is
// sent the button is busy, so a second tap sends nothing; a failed send shows the caller's message above
// it. It takes typed props and calls no server; the modal sheet around it comes with the screen.
import { tokens } from '@cousj/design-tokens';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatTime, pickupRange } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, NoteField, StatusStrip, SwitchRow } from '../../../ui';
import { tripDay } from '../trip-day';
import { SheetTitle } from '../../../ui/SheetTitle';
import { hiddenFromAccessibility } from '../../../ui/state';
import { useConnection } from '../../../lib/connection';
import { OfflineReason } from '../../connection';

export type RequestStop =
  | {
      direction: 'to_campus';
      /** The pin's place label. */
      label: string;
      /** The quoted pickup ETA (`prospect_preview.pickup_eta_at`). */
      pickupEtaAt: Date;
      /** The pickup stop's `promised_at`; a prospect has none yet. */
      promisedPickupAt?: Date;
      /** The server's minutes added for the driver, shown as given (04 §2.3 `detour_min_display`). */
      detourMinDisplay: number;
    }
  | { direction: 'from_campus'; label: string };

export interface RequestSeatSheetProps {
  /** The driver's full name (05 §4.3). */
  driverName: string;
  departureAt: Date;
  campus: { shortName: string };
  stop: RequestStop;
  /** The caller's clock, for "Today" and "Tomorrow". */
  now: Date;
  /** The trip repeats weekly and this is its weekday, "Monday": the sheet offers "Every Monday" (S0-90). */
  weeklyOn?: string;
  /** The search asked for every week (M22): the switch starts on. */
  weeklyPreset?: boolean;
  /** Sends the request; the note comes trimmed, empty when none was written. */
  onSubmit: (request: { note: string; weekly?: true }) => void;
  /** As a sheet: its visible Close (a11y P9, G8: no drag-only way out). */
  onClose?: () => void;
  submitting?: boolean;
  /** The message of a failed send, already translated. */
  error?: string;
  /** The cost share of this seat, under where it is picked up (M27). */
  cost?: ReactNode;
}

/** The pickup range's two times and the server's added minutes, which the client never computes. */
function pickupTimes(stop: Extract<RequestStop, { direction: 'to_campus' }>) {
  const range = pickupRange(stop.pickupEtaAt, stop.promisedPickupAt);
  return {
    from: formatTime(range.from),
    to: formatTime(range.to),
    minutes: stop.detourMinDisplay,
  };
}

export function RequestSeatSheet({
  driverName,
  departureAt,
  campus,
  stop,
  now,
  weeklyOn,
  weeklyPreset = false,
  onSubmit,
  submitting = false,
  onClose,
  error,
  cost,
}: RequestSeatSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [note, setNote] = useState('');
  const [weekly, setWeekly] = useState(weeklyPreset);
  const { offline } = useConnection();
  const grey = { color: theme.colors.onSurfaceVariant };
  const lineOf = (spoken: boolean) => {
    const values = {
      date: tripDay(t, departureAt, now, spoken),
      campus: campus.shortName,
      name: driverName,
    };
    return stop.direction === 'to_campus'
      ? t('trip.request.subtitle.to', values)
      : t('trip.request.subtitle.from', values);
  };
  const times = stop.direction === 'to_campus' ? pickupTimes(stop) : undefined;
  return (
    <View
      testID="trip.request"
      style={{
        backgroundColor: theme.colors.surface,
        paddingHorizontal: tokens.layout.gutter,
        // No top padding: the sheet's 48 dp handle row is the gap (issue 1418, system-9).
        paddingBottom: theme.space['4'],
        gap: theme.space['4'],
      }}
    >
      <View>
        <SheetTitle title={t('trip.request.title')} />
        <AppText role="secondary" style={grey} accessibilityLabel={lineOf(true)}>
          {lineOf(false)}
        </AppText>
      </View>
      <View style={{ flexDirection: 'row', gap: theme.space['3'] }}>
        {/* The teal dot of the member's own pickup, in its halo (M27). */}
        <View
          testID="trip.request.pickup-dot"
          {...hiddenFromAccessibility}
          style={{
            width: theme.space['5'],
            height: theme.space['5'],
            borderRadius: theme.radius.full,
            backgroundColor: theme.colors.tealWash,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View
            style={{
              width: theme.space['3'],
              height: theme.space['3'],
              borderRadius: theme.radius.full,
              backgroundColor: theme.colors.success,
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <AppText role="caption" style={grey}>
            {stop.direction === 'to_campus'
              ? t('trip.request.pickup.label')
              : t('trip.request.dropoff.label')}
          </AppText>
          <AppText role="body">{stop.label}</AppText>
          {times === undefined ? null : (
            <AppText
              role="secondary"
              style={grey}
              accessibilityLabel={t('trip.request.pickup.detail.a11y', times)}
            >
              {t('trip.request.pickup.detail', times)}
            </AppText>
          )}
        </View>
      </View>
      {cost}
      {weeklyOn === undefined ? null : (
        <SwitchRow
          label={t('trip.request.weekly.label', { weekday: weeklyOn })}
          supporting={t('trip.request.weekly.hint')}
          checked={weekly}
          onChange={setWeekly}
          disabled={submitting}
          testID="trip.request.weekly"
        />
      )}
      <NoteField
        label={t('trip.request.note.label')}
        value={note}
        onChangeText={setNote}
        testID="trip.request.note"
      />
      {error === undefined ? null : <StatusStrip kind="error" text={error} />}
      <AppButton
        size="lg"
        icon="seats"
        label={t('trip.request.submit')}
        loading={submitting}
        disabled={offline}
        onPress={() => {
          onSubmit({
            note: note.trim(),
            ...(weekly && weeklyOn !== undefined ? { weekly: true } : {}),
          });
        }}
        testID="trip.request.submit"
      />
      <OfflineReason />
      {onClose === undefined ? null : (
        <AppButton
          variant="tertiary"
          size="lg"
          label={t('common.close')}
          onPress={onClose}
          disabled={submitting}
          testID="trip.request.close"
        />
      )}
    </View>
  );
}
