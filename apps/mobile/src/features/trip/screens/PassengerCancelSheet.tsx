// M31 for the passenger (05 M31, S0-67; B36 part 5): ConfirmSheet over the trip. "Cancel your seat?" (no trip line:
// the sheet opens from the trip page, S0-111b); on a late cancel a warning strip (LateCancelNotice) "Departure is
// less than 2 hours away, so this counts as a late cancellation. {{name}} will be notified."; a free cancel (more
// than 2 h before, or after the driver changed the trip) shows no strip. Cancel my seat (filled red, its name
// repeating the consequence, 05 M31 A11y) over Keep my seat. The terms are the server's (05 M31 Accept): until they
// come, or when they could not be read (an error strip with Try again), Cancel my seat cannot run. Fed by props:
// the page reads the terms and sends the cancel. Without the wallet (X6 off, the default) the notice has no fee
// amount: the amount line is X6's, with the wallet. On a weekly seat the sheet first asks the scope (S0-111):
// "Only Mon 12 Oct" or "Stop my weekly seat", which cancels this day too and books no new week (B37).
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { usd } from '../../cost-share';
import { AppText, ConfirmSheet, StatusStrip, ToggleChip } from '../../../ui';
import type { TermsQuery, WeeklyQuery } from '../trip-writes';

const REF = 'M31';

export interface PassengerCancelSheetProps {
  visible: boolean;
  /** The server's terms for this seat (get_cancel_terms). */
  terms: TermsQuery;
  /** The driver's full name, for the late notice. */
  driverName: string;
  /** The cancel runs. */
  submitting: boolean;
  /** A refused cancel, already translated. */
  error?: string;
  onConfirm: () => void;
  /** Keep my seat, the scrim, back and a swipe down. */
  onKeep: () => void;
  /** Reads the terms again after a failed read. */
  onRetry: () => void;
  /** Whether the seat renews: Cancel my seat waits for the answer. */
  weeklyRead?: WeeklyQuery;
  onRetryWeekly?: () => void;
  /** The seat renews weekly: this trip's date, and whether the weekly seat stops too. */
  weekly?: { date: string; stop: boolean; onStop: (stop: boolean) => void };
}

export function PassengerCancelSheet({
  visible,
  terms,
  driverName,
  submitting,
  error,
  onConfirm,
  onKeep,
  onRetry,
  weekly,
  weeklyRead = { status: 'none' },
  onRetryWeekly,
}: PassengerCancelSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const ready = terms.status === 'ready' ? terms.terms : null;
  // X6: an amount only when the server holds money for this seat, and then the TEST MODE strip comes first (05 M31).
  const fee = ready?.countsAsLate === true ? (ready.feeMinor ?? 0) : 0;
  let late: string | null = null;
  if (fee > 0) {
    const amount = t('wallet.amount', { value: `$${usd(fee)}` });
    late = t('trip.cancel.seat.late.fee', { fee: amount, name: driverName });
  } else if (ready?.countsAsLate === true) {
    late = t('trip.cancel.seat.late', { name: driverName });
  }
  const failure = terms.status === 'error' ? errorText(terms.error, REF) : null;
  const weeklyFailure = weeklyRead.status === 'error' ? errorText(weeklyRead.error, REF) : null;
  const known = weeklyRead.status === 'none' || weeklyRead.status === 'ready';
  const confirmLabel = t('trip.cancel.seat.confirm');
  const spoken =
    late === null ? confirmLabel : t('trip.cancel.seat.confirm.a11y', { consequence: late });

  return (
    <ConfirmSheet
      visible={visible}
      title={t('trip.cancel.seat.title')}
      content={
        <View style={{ gap: theme.space['3'] }}>
          {fee > 0 ? <StatusStrip kind="test" text={t('wallet.testBanner')} /> : null}
          {weekly === undefined ? null : (
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={t('trip.cancel.seat.scope')}
              testID="trip.cancel.scopes"
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                columnGap: theme.space['2'],
                // Each 32 dp chip has 8 dp of slop above and below: room for two stacked slops between wrapped
                // rows and for one above the first and below the last, so each target stays 48 dp.
                rowGap: theme.size.touchMin - theme.space['7'],
                paddingVertical: (theme.size.touchMin - theme.space['7']) / 2,
              }}
            >
              <ToggleChip
                kind="radio"
                label={t('trip.cancel.seat.scope.one', { date: weekly.date })}
                checked={!weekly.stop}
                onChange={() => weekly.onStop(false)}
                disabled={submitting}
                testID="trip.cancel.scope.occurrence"
              />
              <ToggleChip
                kind="radio"
                label={t('trip.cancel.seat.scope.weekly')}
                checked={weekly.stop}
                onChange={() => weekly.onStop(true)}
                disabled={submitting}
                testID="trip.cancel.scope.weekly"
              />
            </View>
          )}
          {weekly?.stop === true ? (
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {t('trip.cancel.seat.weekly.note')}
            </AppText>
          ) : null}
          {terms.status === 'loading' || (weeklyRead.status === 'loading' && ready !== null) ? (
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {t('trip.cancel.seat.loading')}
            </AppText>
          ) : null}
          {failure === null ? null : (
            <StatusStrip
              kind="error"
              text={t(failure.key, failure.params)}
              onPress={() => {
                onRetry();
                if (weeklyRead.status === 'error') onRetryWeekly?.();
              }}
              action="retry"
              testID="trip.cancel.terms.error"
            />
          )}
          {weeklyFailure === null || failure !== null ? null : (
            <StatusStrip
              kind="error"
              text={t(weeklyFailure.key, weeklyFailure.params)}
              onPress={() => onRetryWeekly?.()}
              action="retry"
              testID="trip.cancel.weekly.error"
            />
          )}
          {late === null ? null : <StatusStrip kind="warning" text={late} />}
          {error === undefined ? null : (
            <StatusStrip kind="error" text={error} testID="trip.cancel.refusal" />
          )}
        </View>
      }
      confirm={{
        label: confirmLabel,
        accessibilityLabel: spoken,
        destructive: true,
        busy: submitting,
        disabled: ready === null || !known,
        onPress: () => {
          if (ready === null || !known) return;
          onConfirm();
        },
      }}
      cancelLabel={t('trip.cancel.seat.keep')}
      onCancel={onKeep}
      testID="trip.cancel.sheet"
    />
  );
}
