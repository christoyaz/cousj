// M62, Report (05 M62 as amended by S0-127; a11y-annotations M62 and P9; copy-notes §M62): two steps in one
// component, drawn over the screen it opens from. Step 1: "Report <full name>", "What happened?" and the
// categories as rows. Step 2: the chosen category as the title, the optional note (at most 1,000
// characters; its counter shows only near the limit), the "Also block <full name>" checkbox, the line
// "A moderator reviews every report. <full name> isn't told who reported.", and Send report. Each step has
// a visible Close (checklist G8, P9: no drag-only way out); step 2 also has Back to the list. Payment
// problem is a row only when X6 is on. It is the sheet's content only: the modal, the scrim and the focus
// on the title come from the sheet host the route wraps it in (as PersonCardScreen). A pure component: the
// caller sends the report and says how it went (`status`); the note goes to `onSubmit` and nowhere else,
// never to a log (08).
import { tokens } from '@cousj/design-tokens';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import {
  AppButton,
  AppIconButton,
  AppText,
  AppTextField,
  AttestationItem,
  ListRow,
  StatusStrip,
} from '../../../ui';
import { PAYMENT_ROW, PICKABLE_ROWS, type ReportCategoryRow } from '../categories';
import type { ReportSendStatus, ReportSubmission } from '../types';
import { SheetTitle } from '../../../ui/SheetTitle';
import { useConnection } from '../../../lib/connection';
import { OfflineReason } from '../../connection';

/** The note's limit (05 M62; 03 `create_report` `p_note` ≤ 1000). */
export const REPORT_NOTE_MAX = 1000;
/** The counter appears from here: 90 % of the limit. */
const COUNTER_FROM = 900;

export interface ReportSheetProps {
  /** The member's full name (05 identity rules: a ride context shows the full name). */
  subjectName: string;
  /** Sends the report; the caller then sets `status`. */
  onSubmit: (report: ReportSubmission) => void;
  /** Close, on either step. */
  onClose: () => void;
  status: ReportSendStatus;
  /** Payment problem (X6) is listed only when the wallet is on. */
  showPaymentCategory?: boolean;
  /** False when there is nothing to block (a trip or a message of nobody blockable): no checkbox. */
  canBlock?: boolean;
  /**
   * True for a report filed from a chat: step 2 offers "Attach my messages with <name>", ticked, and the answer
   * is the reporter's yes to attaching the pair's conversation (03 `create_report`). False elsewhere: no box,
   * and nothing attached.
   */
  canAttachConversation?: boolean;
  /** The report of a trip group's line (M71): the box says what the yes shares there, others' lines included. */
  groupLine?: boolean;
}

/** The details box's least height (the S11-Safety board). */
const NOTE_HEIGHT = 88;

function Heading({ text, role }: { text: string; role?: 'cardTitle' }) {
  return <SheetTitle title={text} style={{ flex: 1 }} {...(role === undefined ? {} : { role })} />;
}

export function ReportSheet({
  subjectName,
  onSubmit,
  onClose,
  status,
  showPaymentCategory = false,
  canBlock = true,
  canAttachConversation = false,
  groupLine = false,
}: ReportSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { offline } = useConnection();
  const [picked, setPicked] = useState<ReportCategoryRow | null>(null);
  const [note, setNote] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [attach, setAttach] = useState(true);
  const sending = status === 'sending';
  const page = {
    paddingHorizontal: tokens.layout.gutter,
    paddingBottom: theme.space['3'],
    gap: theme.space['3'],
  };
  const close = (
    <AppButton
      size="lg"
      variant="tertiary"
      label={t('common.close')}
      disabled={sending}
      onPress={onClose}
      testID="report-close"
    />
  );

  if (picked === null) {
    const rows = showPaymentCategory
      ? [...PICKABLE_ROWS.slice(0, -1), PAYMENT_ROW, ...PICKABLE_ROWS.slice(-1)]
      : PICKABLE_ROWS;
    return (
      <View testID="report-sheet" style={page}>
        <Heading text={t('report.title', { name: subjectName })} />
        <AppText role="body" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('report.question')}
        </AppText>
        <View style={{ marginHorizontal: -tokens.layout.gutter }}>
          {rows.map((row) => (
            <ListRow
              key={row.key}
              divider
              title={t(row.label)}
              onPress={() => {
                setPicked(row);
              }}
              testID={`report-category-${row.key}`}
            />
          ))}
        </View>
        {close}
      </View>
    );
  }

  const submit = () => {
    const trimmed = note.trim();
    onSubmit({
      category: picked.category,
      note: trimmed === '' ? null : trimmed,
      alsoBlock: canBlock && alsoBlock,
      includeConversation: canAttachConversation && attach,
    });
  };
  const counted = { count: note.length, max: REPORT_NOTE_MAX };
  return (
    <View testID="report-sheet" style={page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
        <AppIconButton
          icon="back"
          accessibilityLabel={t('common.back.a11y')}
          disabled={sending}
          onPress={() => {
            setPicked(null);
            setNote('');
            setAlsoBlock(false);
            setAttach(true);
          }}
          testID="report-back"
        />
        <Heading text={t(picked.label)} role="cardTitle" />
      </View>
      <View>
        {/* AppTextField's own counter shows at every length, so the limit is kept here and the counter drawn
            only near it (05 M62: "Note ≤ 1,000 characters"; the design asks for no always-on counter). */}
        <AppTextField
          label={t('report.details.label')}
          value={note}
          onChangeText={(text) => {
            setNote(text.slice(0, REPORT_NOTE_MAX));
          }}
          multiline
          minHeight={NOTE_HEIGHT}
          readOnly={sending}
          testID="report-note"
        />
        {note.length < COUNTER_FROM ? null : (
          <AppText
            role="caption"
            accessibilityLabel={t('common.field.counter.a11y', counted)}
            style={{ alignSelf: 'flex-end', color: theme.colors.onSurfaceVariant }}
          >
            {t('common.field.counter', counted)}
          </AppText>
        )}
      </View>
      {canAttachConversation || canBlock ? (
        <View testID="report-options" style={{ marginHorizontal: -tokens.layout.gutter }}>
          {canAttachConversation ? (
            <AttestationItem
              label={
                groupLine
                  ? t('report.attachNearby')
                  : t('report.attachConversation', { name: subjectName })
              }
              checked={attach}
              onChange={setAttach}
              disabled={sending}
              testID="report-attach-conversation"
            />
          ) : null}
          {canBlock ? (
            <AttestationItem
              label={t('report.alsoBlock', { name: subjectName })}
              checked={alsoBlock}
              onChange={setAlsoBlock}
              disabled={sending}
              testID="report-also-block"
            />
          ) : null}
        </View>
      ) : null}
      <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
        {t('report.moderatorNote', { name: subjectName })}
      </AppText>
      {status === 'error' ? (
        <StatusStrip kind="error" text={t('report.error.sendFailed')} testID="report-status" />
      ) : status === 'rate_limited' ? (
        <StatusStrip kind="warning" text={t('report.error.rateLimited')} testID="report-status" />
      ) : null}
      <AppButton
        size="lg"
        label={t('report.send')}
        loading={sending}
        disabled={status === 'rate_limited' || offline}
        onPress={submit}
        testID="report-send"
      />
      <OfflineReason />
      {close}
    </View>
  );
}
