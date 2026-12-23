// "Interrupt this trip?" (03 TR-7; 05 M36; B38 leftovers): ConfirmSheet over the driver's trip day, opened by
// "Interrupt trip" while the trip runs. One question, "What happened?", with the four reasons the server takes as
// radios; under them what the chosen reason does to the passengers on board (a late cancellation of the driver for
// `other`, a moderator's decision and no mark of itself for the three others); an optional note (500). "Interrupt
// trip" (filled red) cannot run before a reason is chosen; "Keep driving" is the way out. The reason and the note
// start empty each time the sheet opens. Fed by props: the host sends and shows the server's refusal.
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppText, AppTextField, ConfirmSheet, StatusStrip, ToggleChip } from '../../../ui';
import {
  INTERRUPT_NOTE_MAX,
  INTERRUPT_REASONS,
  INTERRUPT_REASON_KEYS,
  interruptConsequence,
  type InterruptReason,
} from '../interrupt-trip';

export interface InterruptSheetProps {
  visible: boolean;
  /** The write runs. */
  submitting: boolean;
  /** A refused interrupt, already translated. */
  error?: string | undefined;
  onConfirm: (input: { reason: InterruptReason; note: string }) => void;
  /** Keep driving, the scrim, back and a swipe down. */
  onKeep: () => void;
}

export function InterruptSheet({
  visible,
  submitting,
  error,
  onConfirm,
  onKeep,
}: InterruptSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [reason, setReason] = useState<InterruptReason | null>(null);
  const [note, setNote] = useState('');
  // Each opening starts with no reason and no note.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setReason(null);
      setNote('');
    }
  }
  const consequence = interruptConsequence(reason);
  return (
    <ConfirmSheet
      visible={visible}
      title={t('tripday.interrupt.title')}
      body={t('tripday.interrupt.body')}
      content={
        <View style={{ gap: theme.space['3'] }}>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t('tripday.interrupt.reason')}
            testID="tripday.interrupt.reasons"
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              columnGap: theme.space['2'],
              // Each 32 dp chip has 8 dp of slop above and below: two stacked slops between wrapped rows and one
              // above the first row and below the last, so each target stays 48 dp.
              rowGap: theme.size.touchMin - theme.space['7'],
              paddingVertical: (theme.size.touchMin - theme.space['7']) / 2,
            }}
          >
            {INTERRUPT_REASONS.map((code) => (
              <ToggleChip
                key={code}
                kind="radio"
                label={t(INTERRUPT_REASON_KEYS[code])}
                checked={reason === code}
                onChange={() => setReason(code)}
                disabled={submitting}
                testID={`tripday.interrupt.reason.${code}`}
              />
            ))}
          </View>
          {consequence === null ? null : (
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {t(consequence)}
            </AppText>
          )}
          <AppTextField
            label={t('tripday.interrupt.note')}
            value={note}
            onChangeText={setNote}
            maxLength={INTERRUPT_NOTE_MAX}
            multiline
            readOnly={submitting}
            testID="tripday.interrupt.note"
          />
          {error === undefined ? null : (
            <StatusStrip kind="error" text={error} testID="tripday.interrupt.refusal" />
          )}
        </View>
      }
      confirm={{
        label: t('tripday.interrupt.confirm'),
        destructive: true,
        busy: submitting,
        disabled: reason === null,
        onPress: () => {
          if (reason !== null) onConfirm({ reason, note: note.trim() });
        },
      }}
      cancelLabel={t('tripday.interrupt.keep')}
      onCancel={onKeep}
      testID="tripday.interrupt.sheet"
    />
  );
}
