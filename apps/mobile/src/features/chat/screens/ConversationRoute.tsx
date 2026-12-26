// M42's route (05 §3.2 `(app)/chat/[conversationId]`, M42; B35 part 3c): what the route file re-exports. It
// reads the thread of the `conversationId` param through useConversation (conversation-queries.ts) and draws
// ConversationScreen: the other member and the trip in the header, the messages oldest first with my sends'
// states (sending, sent, failed with Retry), the quick replies of my side only from T−60 until the ride is
// over (quickRepliesOpen; a trip that arrived, completed, was cancelled or lapsed has none), the composer, or
// the read-only banner with the deletion date in its place. A removed message reads "Message removed". The
// server's refusal of a send is worded with errorText; "Reconnecting…" shows after 5 s without the topic.
// While the read runs, S-LOAD; a failed read, S-ERR with Try again; `not_found`, a param that is no id, and a
// thread whose other member is hidden (a block, a sanction, a deletion) are M68, which never says why (05
// M68, 08 §6.4). The header opens M35 and, by its action, M26; ⋯ opens the menu sheet over the chat (05 M42,
// S0-127): "Report <full name>", then M62's two sheets, whose send is one create_report on the member, from the
// chat, with the pair's conversation and, when ticked, a block (useReportMember); a snackbar confirms (B39 part
// 3b). Block's own row waits for M63's route. The clock moves every 30 s, so the chips
// appear at T−60 on an open screen. B35 part 3d: my stored message reads "Read" (the double check) once the
// other member's read marker (`other_read_at`, the time of the newest message they read) reaches its time, to
// the microsecond; a send waiting for the network is a pending bubble like one being sent (05 §9.1); the
// earlier messages load from the top of the thread.
import type { Conversation, Message } from '@cousj/schemas';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, AppSnackbar, ErrorState, ModalSheet, Skeleton } from '../../../ui';
import { hiddenFromAccessibility } from '../../../ui/state';
import { NotFoundRoute } from '../../boot';
import {
  MemberMenuSheet,
  ReportSheet,
  useReportMember,
  type ReportOutcome,
  type ReportSubmission,
} from '../../safety';
import type { ChatMessage } from '../components/MessageThread';
import { useConversation, type PendingSend } from '../conversation-queries';
import { quickRepliesOpen, type RideSide } from '../quick-replies';
import { ConversationScreen } from './ConversationScreen';
import { OfflineNotice } from '../../connection';

/** The reference errors.unknown shows: this screen's id, until a request id exists (05 §4.4). */
const REF = 'M42';
const TICK_MS = 30_000;
const PENDING = 'pending:';
const OVER = new Set<Conversation['trip']['status']>([
  'arrived',
  'completed',
  'cancelled',
  'lapsed',
]);

function useNow(): Date {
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
function chatMessages(
  side: RideSide,
  messages: readonly Message[],
  pending: readonly PendingSend[],
  removed: string,
  otherReadAt: string | null,
): ChatMessage[] {
  const theirs: RideSide = side === 'driver' ? 'passenger' : 'driver';
  return [
    ...messages.map((m) => ({
      id: String(m.id),
      at: m.createdAt,
      mine: m.mine,
      side: m.mine ? side : theirs,
      body: m.removed ? removed : m.body,
      quickReplyCode: m.removed ? null : m.quickReplyCode,
      reportable: !m.mine && !m.removed && m.kind !== 'system',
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

/** The ⋯ menu, then M62's sheets (S0-127): one is open at a time. */
type Sheet = 'closed' | 'menu' | 'report';
/** What the snackbar says after a send that filed the report. */
type Filed = Exclude<ReportOutcome, 'failed'>;

export function ConversationRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const params = useLocalSearchParams<{ conversationId?: string | string[] }>();
  // A list or no value is no id: useConversation answers notFound for it without a call.
  const conversationId = typeof params.conversationId === 'string' ? params.conversationId : '';
  const focused = useIsFocused();
  const { query, retry, send, resend, loadOlder } = useConversation(conversationId, focused);
  const now = useNow();
  const [draft, setDraft] = useState('');
  const [sheet, setSheet] = useState<Sheet>('closed');
  const [filed, setFiled] = useState<Filed | null>(null);
  // The one message the open report is about; undefined is a report of the member (the ⋯ menu).
  const [reported, setReported] = useState<string>();
  const report = useReportMember();
  // The member blocked from here. Kept apart from `filed`, which a later report overwrites.
  const [blocked, setBlocked] = useState(false);
  // The block hides this thread from both (05 P8): leave it once the confirmation has gone, and only while it
  // is the page on top, so that a page opened from the header stays.
  const leave = blocked && filed === null && focused;
  useEffect(() => {
    if (leave) router.dismissTo('/chats');
  }, [leave, router]);

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/chats');
  };
  if (query.status === 'notFound') return <NotFoundRoute />;
  if (query.status === 'ready') {
    const { conversation } = query;
    const other = conversation.otherMember;
    if (other === null) return <NotFoundRoute />;
    const trip = conversation.trip;
    const departureAt = new Date(trip.departureAt);
    const open = conversation.state === 'open';
    const refusal = query.refusal === null ? undefined : errorText(query.refusal, REF);
    const name = `${other.firstName} ${other.lastName}`;
    const closeSheet = () => {
      report.reset();
      // The subject is kept until the next report sets its own: the sheet must not change while it slides away.
      setSheet('closed');
    };
    const sendReport = async (submission: ReportSubmission) => {
      const outcome = await report.submit(other.id, submission, reported);
      if (outcome === null || outcome === 'failed') return;
      setSheet('closed');
      setFiled(outcome);
      if (outcome === 'sent_blocked') setBlocked(true);
    };
    const filedText: Record<Filed, string> = {
      sent: t('report.sent'),
      sent_blocked: t('report.sent.blocked', { name }),
      sent_block_failed: t('report.sent.blockFailed', { name }),
    };
    return (
      <View style={{ flex: 1 }}>
        {/* Behind an open sheet the chat is out of a screen reader's reach (TalkBack ignores the sheet's modal
            flag), so a report cannot change its subject half written. */}
        <View style={{ flex: 1 }} {...(sheet === 'closed' ? {} : hiddenFromAccessibility)}>
          <ConversationScreen
            other={{ name, verified: other.verified }}
            trip={{ direction: trip.direction, campusCode: trip.campus.code, departureAt }}
            side={conversation.role}
            messages={chatMessages(
              conversation.role,
              query.messages,
              query.pending,
              t('chat.message.removed'),
              conversation.otherReadAt,
            )}
            now={now}
            quickReplies={
              open && quickRepliesOpen({ departureAt, arrived: OVER.has(trip.status), now })
            }
            readOnly={open ? null : { kept: false, deletesOn: new Date(conversation.purgeAfter) }}
            draft={draft}
            onChangeDraft={setDraft}
            onSend={() => {
              const body = draft.trim();
              if (body === '') return;
              send({ body });
              setDraft('');
            }}
            onQuickReply={(code) => send({ quickReply: code })}
            onRetry={(id) => {
              if (id.startsWith(PENDING)) resend(id.slice(PENDING.length));
            }}
            onBack={onBack}
            onOpenPerson={() => router.push(`/person/${other.id}?context=trip:${trip.id}`)}
            onOpenTrip={() => router.push(`/trip/${trip.id}`)}
            onReport={(id) => {
              if (sheet !== 'closed') return;
              setReported(id);
              setSheet('report');
            }}
            onMore={() => {
              if (sheet !== 'closed') return;
              setReported(undefined);
              setSheet('menu');
            }}
            focused={focused}
            refusal={refusal === undefined ? undefined : t(refusal.key, refusal.params)}
            reconnecting={query.reconnecting}
            older={query.older}
            onLoadOlder={loadOlder}
          />
        </View>
        <ModalSheet
          visible={sheet === 'menu'}
          onDismiss={closeSheet}
          testID="conversation-menu-sheet"
        >
          <MemberMenuSheet
            personName={name}
            onReport={() => setSheet('report')}
            onClose={closeSheet}
          />
        </ModalSheet>
        <ModalSheet
          visible={sheet === 'report'}
          busy={report.status === 'sending'}
          onDismiss={closeSheet}
          testID="conversation-report-sheet"
        >
          <ReportSheet
            key={reported ?? 'member'}
            subjectName={name}
            status={report.status}
            canAttachConversation
            onSubmit={(submission) => void sendReport(submission)}
            onClose={closeSheet}
          />
        </ModalSheet>
        {/* Above the composer, so the confirmation hides nothing the member types in. */}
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
            message={filed === null ? '' : filedText[filed]}
            onDismiss={() => setFiled(null)}
            testID="conversation-report-sent"
          />
        </View>
      </View>
    );
  }
  let body;
  if (query.status === 'loading') {
    body = <Skeleton screen={t('chat.loading.screen')} rows={3} testID="conversation-loading" />;
  } else {
    const message = errorText(query.error, REF);
    body = (
      <ErrorState
        text={t(message.key, message.params)}
        onRetry={retry}
        onHelp={() => router.push('/help')}
        retrying={query.retrying}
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
