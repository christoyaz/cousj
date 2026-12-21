// M31 for the passenger (05 M31, S0-67; B36 part 5): ConfirmSheet over the trip. "Cancel your seat?" (no trip line:
// the sheet opens from the trip page, S0-111b); on a late cancel a warning strip (LateCancelNotice) "Departure is
// less than 2 hours away, so this counts as a late cancellation. {{name}} will be notified."; a free cancel (more
// than 2 h before, or after the driver changed the trip) shows no strip. Cancel my seat (filled red, its name
// repeating the consequence, 05 M31 A11y) over Keep my seat. The terms are the server's (05 M31 Accept): until they
// come, or when they could not be read (an error strip with Try again), Cancel my seat cannot run. Fed by props:
// the page reads the terms and sends the cancel. Without the wallet (X6 off, the default) the notice has no fee
// amount: the amount line is X6's, with the wallet; the weekly seat's scope comes with B29.
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppText, ConfirmSheet, StatusStrip } from '../../../ui';
import type { TermsQuery } from '../trip-writes';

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
}: PassengerCancelSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const ready = terms.status === 'ready' ? terms.terms : null;
  const late =
    ready?.countsAsLate === true ? t('trip.cancel.seat.late', { name: driverName }) : null;
  const failure = terms.status === 'error' ? errorText(terms.error, REF) : null;
  const confirmLabel = t('trip.cancel.seat.confirm');
  const spoken =
    late === null ? confirmLabel : t('trip.cancel.seat.confirm.a11y', { consequence: late });

  return (
    <ConfirmSheet
      visible={visible}
      title={t('trip.cancel.seat.title')}
      content={
        <View style={{ gap: theme.space['3'] }}>
          {terms.status === 'loading' ? (
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {t('trip.cancel.seat.loading')}
            </AppText>
          ) : null}
          {failure === null ? null : (
            <StatusStrip
              kind="error"
              text={t(failure.key, failure.params)}
              onPress={onRetry}
              action="retry"
              testID="trip.cancel.terms.error"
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
        disabled: ready === null,
        onPress: () => {
          if (ready === null) return;
          onConfirm();
        },
      }}
      cancelLabel={t('trip.cancel.seat.keep')}
      onCancel={onKeep}
      testID="trip.cancel.sheet"
    />
  );
}
