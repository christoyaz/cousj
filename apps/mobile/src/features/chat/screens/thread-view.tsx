// What the 1:1 route (M42) and the trip group's (M71, B92) share: the clock, the screen's messages from the
// stored and pending ones, and the loading and error states.
import type { Message } from '@cousj/schemas';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { errorText, type AppError } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, AppSnackbar, ErrorState, Skeleton } from '../../../ui';
import { OfflineNotice } from '../../connection';
import type { ReportOutcome } from '../../safety';
import { fullName } from '../chat-rows';
import type { ChatMessage } from '../components/MessageThread';
import type { PendingSend } from '../conversation-queries';
import type { RideSide } from '../quick-replies';

export const PENDING = 'pending:';
export const OVER = new Set<string>(['arrived', 'completed', 'cancelled', 'lapsed']);
const TICK_MS = 30_000;

export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * An ISO 8601 instant as [whole seconds since the epoch, microseconds], so two server times that share a
 * millisecond still compare (Date keeps milliseconds; Postgres keeps microseconds).
 */
function instant(iso: string): [number, number] {
  const fraction = /\.(\d+)/.exec(iso)?.[1] ?? '';
  const seconds = Math.floor(Date.parse(iso.replace(/\.\d+/, '')) / 1000);
  return [seconds, Number(fraction.slice(0, 6).padEnd(6, '0'))];
}

function notAfter(a: string, b: string): boolean {
  const [as, au] = instant(a);
  const [bs, bu] = instant(b);
  return as < bs || (as === bs && au <= bu);
}

/** The screen's messages: the stored ones, then my pending sends, each in the words of its sender's side. */
export function chatMessages(
  side: RideSide,
  messages: readonly Message[],
  pending: readonly PendingSend[],
  removed: string,
  otherReadAt: string | null,
  // A trip group (B92): names over the others' bubbles, and no sender's side to tell but the passengers'.
  group?: { unnamed: string },
): ChatMessage[] {
  const theirs: RideSide = group !== undefined || side === 'driver' ? 'passenger' : 'driver';
  return [
    ...messages.map((m) => ({
      id: String(m.id),
      at: m.createdAt,
      mine: m.mine,
      author:
        group === undefined || m.mine ? undefined : m.sender ? fullName(m.sender) : group.unnamed,
      side: m.mine ? side : theirs,
      body: m.removed ? removed : m.body,
      quickReplyCode: m.removed ? null : m.quickReplyCode,
      // In a group the report is about the line's sender, so a line with none offers nothing.
      reportable:
        !m.mine && !m.removed && m.kind !== 'system' && (group === undefined || Boolean(m.sender)),
      state:
        m.mine && otherReadAt !== null && notAfter(m.createdAt, otherReadAt)
          ? ('read' as const)
          : ('sent' as const),
    })),
    ...pending.map((p) => ({
      id: `${PENDING}${p.clientMsgId}`,
      at: p.at,
      mine: true,
      side,
      body: p.content.body ?? null,
      quickReplyCode: p.content.quickReply ?? null,
      state: p.failed ? ('failed' as const) : ('sending' as const),
    })),
  ];
}

/** What the snackbar says after a send that filed the report. */
export type Filed = Exclude<ReportOutcome, 'failed'>;

/** The confirmation of a report filed from a thread, naming the member it was about. */
export function ReportFiled({
  filed,
  name,
  onDismiss,
}: {
  filed: Filed | null;
  name: string;
  onDismiss: () => void;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const text: Record<Filed, string> = {
    sent: t('report.sent'),
    sent_blocked: t('report.sent.blocked', { name }),
    sent_block_failed: t('report.sent.blockFailed', { name }),
  };
  return (
    // Above the composer, so the confirmation hides nothing the member types in.
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        top: theme.space['0'],
        start: theme.space['0'],
        end: theme.space['0'],
        bottom: bottom + theme.size.touchMin + theme.space['4'],
      }}
    >
      <AppSnackbar
        visible={filed !== null}
        message={filed === null ? '' : text[filed]}
        onDismiss={onDismiss}
        testID="conversation-report-sent"
      />
    </View>
  );
}

/** S-LOAD (`error` null) and S-ERR, under a back button. */
export function ThreadFallback({
  error,
  retrying,
  onRetry,
  onBack,
  reference,
}: {
  error: AppError | null;
  retrying?: boolean;
  onRetry: () => void;
  onBack: () => void;
  reference: string;
}) {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  let body;
  if (error === null) {
    body = <Skeleton screen={t('chat.loading.screen')} rows={3} testID="conversation-loading" />;
  } else {
    const message = errorText(error, reference);
    body = (
      <ErrorState
        text={t(message.key, message.params)}
        onRetry={onRetry}
        onHelp={() => router.push('/help')}
        retrying={retrying}
        testID="conversation-error"
      />
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface, paddingTop: top }}>
      <View style={{ paddingHorizontal: theme.space['1'], alignItems: 'flex-start' }}>
        <AppIconButton
          icon="back"
          accessibilityLabel={t('common.back.a11y')}
          onPress={onBack}
          color="onSurface"
          testID="conversation-back"
        />
      </View>
      <OfflineNotice loaded={false} />
      <View style={{ paddingHorizontal: theme.space['4'] }}>{body}</View>
    </View>
  );
}
