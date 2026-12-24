// M31 for the driver (05 M31, S0-67, S0-111; B36 part 4c): ConfirmSheet over the trip. "Cancel your trip?" (no
// date: the sheet opens from the trip page, S0-111b), then "{{n}} passengers will be told." from the server's
// passengers_affected, with " and fully refunded" only when the wallet is on (X6, S0-58, copy-notes conflict 21:
// without it no money moves, so the sheet promises no refund); on a late cancel the late line ("This counts as a late cancellation on
// your record.") and, when the terms ask for one, a required reason (Car problem · Illness · Emergency · Schedule
// change · Other, one radio group) with an optional text of at most 140 characters, shown to the passengers
// (03 `cancel.driver_reason_max_chars`). Cancel trip (filled red) over Keep my trip; the button's name repeats
// the consequence (05 M31 A11y). The terms are the server's (05 M31 Accept): until they come, or when they could
// not be read (an error strip with Try again), Cancel trip cannot run, and a late cancel cannot run without its
// reason. The reason starts empty each time the sheet opens. Fed by props: the page reads the terms and sends.
// The weekly trip's scope (S0-111) comes with B29. With `passenger` (the member's full name) the same sheet removes
// that one passenger from the trip (03 §4.2 remove_passenger; B36): "Remove {{name}}?", "{{name}} will be told.",
// the same late line and reason, Remove passenger over Keep passenger.
import { DRIVER_CANCEL_REASONS, type DriverCancelReason } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppText, AppTextField, ConfirmSheet, StatusStrip, ToggleChip } from '../../../ui';
import type { TermsQuery } from '../trip-writes';

/** 03 `cancel.driver_reason_max_chars`. */
export const REASON_TEXT_MAX = 140;
const REF = 'M31';

const REASON_KEYS = {
  car_problem: tk('trip.cancel.reason.car_problem'),
  illness: tk('trip.cancel.reason.illness'),
  emergency: tk('trip.cancel.reason.emergency'),
  schedule_change: tk('trip.cancel.reason.schedule_change'),
  other: tk('trip.cancel.reason.other'),
} as const satisfies Record<DriverCancelReason, string>;

export interface DriverCancelSheetProps {
  visible: boolean;
  /** The server's terms for this trip (get_cancel_terms). */
  terms: TermsQuery;
  /** The full name of the one passenger the driver removes; absent for the whole trip. */
  passenger?: string;
  /** The wallet is on (X6): the line adds "and fully refunded". Off by default; no flag reader exists yet. */
  walletOn?: boolean;
  /** The cancel runs. */
  submitting: boolean;
  /** A refused cancel, already translated. */
  error?: string;
  onConfirm: (reason: { reasonCode: DriverCancelReason | null; reasonText: string }) => void;
  /** Keep my trip, the scrim, back and a swipe down. */
  onKeep: () => void;
  /** Reads the terms again after a failed read. */
  onRetry: () => void;
}

export function DriverCancelSheet({
  visible,
  terms,
  passenger,
  walletOn = false,
  submitting,
  error,
  onConfirm,
  onKeep,
  onRetry,
}: DriverCancelSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [reasonCode, setReasonCode] = useState<DriverCancelReason | null>(null);
  const [reasonText, setReasonText] = useState('');
  // Each opening starts with no reason.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setReasonCode(null);
      setReasonText('');
    }
  }

  const ready = terms.status === 'ready' ? terms.terms : null;
  const count = ready?.passengersAffected ?? 0;
  const refund =
    ready === null
      ? null
      : passenger !== undefined
        ? t('trip.cancel.passenger.notice', { name: passenger })
        : walletOn
          ? t('trip.cancel.driver.refund', { count })
          : t('trip.cancel.driver.notice', { count });
  const late = ready?.countsAsLate === true ? t('trip.cancel.driver.late') : null;
  const needsReason = ready?.reasonRequired === true;
  const failure = terms.status === 'error' ? errorText(terms.error, REF) : null;
  const confirmLabel =
    passenger === undefined ? t('trip.cancel.driver.confirm') : t('trip.cancel.passenger.confirm');
  const spoken =
    refund === null
      ? confirmLabel
      : passenger === undefined
        ? t('trip.cancel.driver.confirm.a11y', {
            consequence: late === null ? refund : `${refund} ${late}`,
          })
        : t('trip.cancel.passenger.confirm.a11y', {
            consequence: late === null ? refund : `${refund} ${late}`,
          });

  return (
    <ConfirmSheet
      visible={visible}
      title={
        passenger === undefined
          ? t('trip.cancel.driver.title')
          : t('trip.cancel.passenger.title', { name: passenger })
      }
      body={refund ?? undefined}
      content={
        <View style={{ gap: theme.space['3'] }}>
          {terms.status === 'loading' ? (
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {passenger === undefined
                ? t('trip.cancel.driver.loading')
                : t('trip.cancel.passenger.loading')}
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
          {needsReason ? (
            <>
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel={t('trip.cancel.driver.reason')}
                testID="trip.cancel.reasons"
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: theme.space['2'],
                  // Room around the 32 dp chips for their slop, so each target stays 48 dp.
                  paddingVertical: (theme.size.touchMin - theme.space['7']) / 2,
                }}
              >
                {DRIVER_CANCEL_REASONS.map((code) => (
                  <ToggleChip
                    key={code}
                    kind="radio"
                    label={t(REASON_KEYS[code])}
                    checked={reasonCode === code}
                    onChange={() => setReasonCode(code)}
                    disabled={submitting}
                    testID={`trip.cancel.reason.${code}`}
                  />
                ))}
              </View>
              <AppTextField
                label={t('trip.cancel.driver.reasonText')}
                helper={
                  passenger === undefined
                    ? t('trip.cancel.driver.reasonText.helper')
                    : t('trip.cancel.passenger.reasonText.helper', { name: passenger })
                }
                value={reasonText}
                onChangeText={setReasonText}
                maxLength={REASON_TEXT_MAX}
                readOnly={submitting}
                testID="trip.cancel.reasonText"
              />
            </>
          ) : null}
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
        disabled: ready === null || (needsReason && reasonCode === null),
        onPress: () => {
          if (ready === null || (needsReason && reasonCode === null)) return;
          onConfirm({
            reasonCode: needsReason ? reasonCode : null,
            reasonText: needsReason ? reasonText.trim() : '',
          });
        },
      }}
      cancelLabel={
        passenger === undefined ? t('trip.cancel.driver.keep') : t('trip.cancel.passenger.keep')
      }
      onCancel={onKeep}
      testID="trip.cancel.sheet"
    />
  );
}
