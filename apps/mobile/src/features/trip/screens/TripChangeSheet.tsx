// M32 for the passenger (05 M32, S0-111, S8-Changes; B36): a sheet over the trip, "Karim Haddad changed Monday's
// trip", then each change as the old value struck through → the new one (the departure, "At CST by"), the
// passenger's own pickup as the new range alone (the server sends no old pickup), Keep my seat (filled) and Cancel
// for free (outlined; the page opens M31, whose terms are the server's, 05 M32 Writes). Until the change is read
// neither action runs; a failed read has Try again.
// When the driver changed the trip and changed it back before it was read, no field is left: one sentence says so,
// beside the passenger's current pickup on a trip to the campus. The scrim, back and a swipe down close it, and
// change nothing.
// Fed by props: the page reads the change, sends "Keep my seat" and opens M31.
import { tokens } from '@cousj/design-tokens';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { formatTime, formatTimeRange, formatWeekday, pickupRange } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppIcon, AppText, ModalSheet, StatusStrip } from '../../../ui';
import type { AppIconName } from '@cousj/design-tokens/icons';
import { changeRows, isBackToAgreed, type MovedTime } from '../trip-change';
import type { ChangeQuery } from '../useTripChange';
import { SheetTitle } from '../../../ui/SheetTitle';
import { useConnection } from '../../../lib/connection';
import { OfflineReason } from '../../connection';

const REF = 'M32';

export interface TripChangeSheetProps {
  visible: boolean;
  /** The last change, read from the server. */
  query: ChangeQuery;
  /** The driver's full name (05 §4.3 Names: in a ride context). */
  driverName: string;
  /** The trip's departure, for the title's weekday. */
  departureAt: Date;
  direction: 'to_campus' | 'from_campus';
  /** The campus's short name, for "At {{campus}} by". */
  campus: string;
  /** Keep my seat is being sent. */
  keeping: boolean;
  /** A refused Keep my seat, already translated. */
  error?: string;
  onKeep: () => void;
  onCancelFree: () => void;
  /** The scrim, back and a swipe down. */
  onDismiss: () => void;
  /** Reads the change again after a failed read. */
  onRetry: () => void;
}

function Row({
  icon,
  label,
  old,
  now,
  spoken,
}: {
  icon: AppIconName;
  label: string;
  old: string | null;
  now: string;
  spoken: string;
}) {
  const theme = useAppTheme();
  return (
    <View
      accessible
      accessibilityLabel={spoken}
      testID="trip.changes.row"
      style={{ flexDirection: 'row', gap: theme.space['4'], alignItems: 'flex-start' }}
    >
      <AppIcon name={icon} color="onSurfaceVariant" />
      <View style={{ flex: 1 }}>
        <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
          {label}
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
          {old === null ? null : (
            <>
              <AppText
                role="body"
                style={{ color: theme.colors.onSurfaceVariant, textDecorationLine: 'line-through' }}
              >
                {old}
              </AppText>
              <AppIcon name="direction.toCampus" size="sm" color="onSurfaceVariant" />
            </>
          )}
          <AppText role="sectionTitle" accessibilityRole="text">
            {now}
          </AppText>
        </View>
      </View>
    </View>
  );
}

export function TripChangeSheet({
  visible,
  query,
  driverName,
  departureAt,
  direction,
  campus,
  keeping,
  error,
  onKeep,
  onCancelFree,
  onDismiss,
  onRetry,
}: TripChangeSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { offline } = useConnection();
  const ready = query.status === 'ready' ? query.change : null;
  const failure = query.status === 'error' ? errorText(query.error, REF) : null;
  const rows = ready === null ? null : changeRows(ready, direction);
  const noRows =
    rows !== null && rows.departure === null && rows.arrival === null && rows.pickup === null;
  const note =
    ready !== null && isBackToAgreed(ready)
      ? t('trip.changes.back')
      : noRows && !ready?.fields.some((f) => f.name === 'vehicle_id')
        ? t('trip.changes.other')
        : null;
  const title = t('trip.changes.title', {
    name: driverName,
    day: formatWeekday(departureAt, 'long'),
  });
  const moved = (icon: AppIconName, label: string, time: MovedTime) => (
    <Row
      icon={icon}
      label={label}
      old={time.old === null ? null : formatTime(time.old)}
      now={formatTime(time.new)}
      spoken={
        time.old === null
          ? t('trip.changes.row.now', { label, new: formatTime(time.new) })
          : t('trip.changes.row.moved', {
              label,
              old: formatTime(time.old),
              new: formatTime(time.new),
            })
      }
    />
  );
  const pickup = rows?.pickup ?? null;
  const range = pickup === null ? null : pickupRange(pickup);
  const pickupText = range === null ? '' : formatTimeRange(range.from, range.to);
  return (
    <ModalSheet visible={visible} busy={keeping} onDismiss={onDismiss} testID="trip.changes.sheet">
      <View
        style={{
          backgroundColor: theme.colors.surface,
          paddingHorizontal: tokens.layout.gutter,
          // No top padding: the sheet's 48 dp handle row is the gap (issue 1418, system-9).
          paddingBottom: theme.space['4'],
          gap: theme.space['4'],
        }}
      >
        <SheetTitle title={title} />
        {query.status === 'loading' ? (
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('trip.changes.loading')}
          </AppText>
        ) : null}
        {failure === null ? null : (
          <StatusStrip
            kind="error"
            text={t(failure.key, failure.params)}
            onPress={onRetry}
            action="retry"
            testID="trip.changes.error"
          />
        )}
        {rows?.departure == null
          ? null
          : moved('time', t('trip.changes.departure'), rows.departure)}
        {pickup === null ? null : (
          <Row
            icon="pin.mine"
            label={t('trip.changes.pickup')}
            old={null}
            now={pickupText}
            spoken={t('trip.changes.row.now', {
              label: t('trip.changes.pickup'),
              new: pickupText,
            })}
          />
        )}
        {rows?.arrival == null
          ? null
          : moved('campus', t('trip.changes.arrival', { campus }), rows.arrival)}
        {ready?.fields.some((f) => f.name === 'vehicle_id') ? (
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('trip.changes.car')}
          </AppText>
        ) : null}
        {note === null ? null : (
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {note}
          </AppText>
        )}
        {error === undefined ? null : (
          <StatusStrip kind="error" text={error} testID="trip.changes.refusal" />
        )}
        <AppButton
          size="lg"
          icon="accept"
          label={t('trip.changes.keep')}
          loading={keeping}
          disabled={ready === null || offline}
          onPress={() => {
            if (ready === null || keeping) return;
            onKeep();
          }}
          testID="trip.changes.keep"
        />
        <AppButton
          size="lg"
          variant="tertiary"
          label={t('trip.changes.cancelFree')}
          disabled={ready === null || keeping || offline}
          onPress={() => {
            if (ready === null || keeping) return;
            onCancelFree();
          }}
          testID="trip.changes.cancelFree"
        />
        <OfflineReason />
      </View>
    </ModalSheet>
  );
}
