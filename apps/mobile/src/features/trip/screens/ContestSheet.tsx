// M41, the contest sheet (05 M41, S0-116; B38): over the wrap-up, "What happened at the pickup?" for a no-show mark,
// the window ("You can contest until Sat 19 Dec, 07:51"), the reasons as radios (the words of the side that contests,
// the codes of 03 §3.12), "Anything to add (optional)" up to 500 characters, "A moderator decides. Nothing changes
// until then.", Send. Send cannot run before a reason is chosen, and a second tap while the write runs sends nothing.
// A refusal shows above Send and keeps the sheet and what was typed. Fed by props: the host reads, sends and closes.
// The late-arrival question ("Why were you late?", the driver's) says, before the note, that only the driver and the
// moderators can read it (02 §6.8.2, amended Tue 22 Dec 2026: the trip's passengers read no late-arrival contest).
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import type { ContestReasonCode, ContestSubject } from '@cousj/schemas';
import { useState, type Ref } from 'react';
import { Keyboard, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, AppTextField, StatusStrip, ToggleChip } from '../../../ui';
import { sheetTitleRole } from '../../../ui/SheetTitle';
import { CONTEST_REASONS, contestReasonKey } from '../contest';
import { useConnection } from '../../../lib/connection';
import { OfflineReason } from '../../connection';

const TITLE = tk('contest.title');
const TITLE_LATE = tk('contest.late.title');

/** 05 M41: the note's limit. */
export const CONTEST_NOTE_MAX = 500;

export interface ContestSheetProps {
  subject: ContestSubject;
  /** When the window closes (the mark's `contest_until`). */
  until: Date;
  /** The write runs. */
  submitting: boolean;
  /** A refused send, already translated. */
  error?: string;
  /** Send: the chosen reason and the note, trimmed (empty when none). */
  onSubmit: (contest: { reasonCode: ContestReasonCode; note: string }) => void;
  onClose: () => void;
  /** The title's header, where the host moves focus when the sheet shows. */
  titleRef?: Ref<View>;
}

export function ContestSheet({
  subject,
  until,
  submitting,
  error,
  onSubmit,
  onClose,
  titleRef,
}: ContestSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { offline } = useConnection();
  const [reasonCode, setReasonCode] = useState<ContestReasonCode | null>(null);
  const [note, setNote] = useState('');
  const when = `${formatDate(until)}, ${formatTime(until)}`;
  const late = subject === 'late_arrival';
  const title = t(late ? TITLE_LATE : TITLE);
  return (
    <View
      testID="contest"
      style={{
        backgroundColor: theme.colors.surface,
        paddingHorizontal: tokens.layout.gutter,
        // No top padding: the sheet's 48 dp handle row is the gap (issue 1418, system-9).
        paddingBottom: theme.space['4'],
        gap: theme.space['4'],
      }}
    >
      <View>
        {/* Paper's Text gives its ref no node to focus, so the header is a View around the title. */}
        <View ref={titleRef} accessible accessibilityRole="header" accessibilityLabel={title}>
          <AppText role={sheetTitleRole()} accessibilityRole="none">
            {title}
          </AppText>
        </View>
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('contest.window', { when })}
        </AppText>
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('contest.reasons')}
        testID="contest.reasons"
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          columnGap: theme.space['2'],
          // Each 32 dp chip has 8 dp of slop above and below: room for two stacked slops between wrapped rows and
          // for one above the first row and below the last, so each target stays 48 dp.
          rowGap: theme.size.touchMin - theme.space['7'],
          paddingVertical: (theme.size.touchMin - theme.space['7']) / 2,
        }}
      >
        {CONTEST_REASONS[subject].map((code) => (
          <ToggleChip
            key={code}
            kind="radio"
            label={t(contestReasonKey(subject, code))}
            checked={reasonCode === code}
            onChange={() => setReasonCode(code)}
            disabled={submitting}
            testID={`contest.reason.${code}`}
          />
        ))}
      </View>
      {late ? (
        <StatusStrip kind="info" text={t('contest.late.noteVisible')} testID="contest.visible" />
      ) : null}
      <AppTextField
        label={t('contest.note.label')}
        value={note}
        onChangeText={setNote}
        maxLength={CONTEST_NOTE_MAX}
        multiline
        readOnly={submitting}
        testID="contest.note"
      />
      <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
        {t('contest.moderatorNote')}
      </AppText>
      {error === undefined ? null : (
        <StatusStrip kind="error" text={error} testID="contest.refusal" />
      )}
      <AppButton
        size="lg"
        label={t('contest.send')}
        loading={submitting}
        disabled={reasonCode === null || offline}
        onPress={() => {
          if (reasonCode === null || submitting) return;
          Keyboard.dismiss(); // the note's field goes once sent
          onSubmit({ reasonCode, note: note.trim() });
        }}
        testID="contest.send"
      />
      <OfflineReason />
      <AppButton
        variant="text"
        label={t('common.close')}
        disabled={submitting}
        onPress={onClose}
        testID="contest.close"
      />
    </View>
  );
}
