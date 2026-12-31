// M71, a trip's group chat (B92; 05 M71, S0-133; review-log X7-3): M42's route with `kind=group`. The same
// hook, screen and rules as 1:1 (read-only, the quick replies on trip day, send, mark read), with the group's
// calls (group-source.ts), "<Day>'s ride · N people" over the trip line, stacked initials, and full names over
// the others' bubbles. The header opens the trip (M26). No ⋯. A long press on another member's line, or its
// accessibility action, opens M62's sheets for that line as in 1:1 (create_report on the message; the yes
// shares nearby lines, others' included). "Also block" is the driver's only: the group does not say who drives,
// and block_user refuses a co-passenger never met one to one. With features.group_chat off it is M68 and calls
// nothing of the group.
import { useIsFocused, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useReadOnNotification } from '../../../lib/app-active';
import { errorText } from '../../../lib/errors';
import { useFeatureFlag } from '../../../lib/feature-flags';
import { ModalSheet } from '../../../ui';
import { hiddenFromAccessibility } from '../../../ui/state';
import { NotFoundRoute } from '../../boot';
import { ReportSheet, useReportMember, type ReportSubmission } from '../../safety';
import { fullName, groupTitle } from '../chat-rows';
import { useConversation } from '../conversation-queries';
import { groupSource } from '../group-source';
import { quickRepliesOpen } from '../quick-replies';
import { ConversationScreen } from './ConversationScreen';
import {
  chatMessages,
  OVER,
  PENDING,
  ReportFiled,
  ThreadFallback,
  useNow,
  type Filed,
} from './thread-view';

const REF = 'M71';

function useBack() {
  const router = useRouter();
  return () => {
    if (router.canGoBack()) router.back();
    else router.replace('/chats');
  };
}

export function GroupConversationRoute({ conversationId }: { conversationId: string }) {
  const { state, retry } = useFeatureFlag('group_chat');
  const onBack = useBack();
  if (state === 'off') return <NotFoundRoute />;
  if (state === 'on') return <GroupThread conversationId={conversationId} />;
  return (
    <ThreadFallback
      error={state === 'error' ? { code: 'unknown', params: {} } : null}
      onRetry={retry}
      onBack={onBack}
      reference={REF}
    />
  );
}

function GroupThread({ conversationId }: { conversationId: string }) {
  const router = useRouter();
  const { t } = useTranslation();
  const onBack = useBack();
  const focused = useIsFocused();
  const [source] = useState(groupSource);
  const { query, retry, send, resend, loadOlder } = useConversation(
    conversationId,
    focused,
    source,
  );
  // As the Chats list does, read again on a new notification. The server announces no join, so a new rider
  // shows with the next message, notification, rejoin or return.
  useReadOnNotification(useCallback(() => source.reread(), [source]));
  // Back in front, read again: a rider who cancelled on the trip screen gets no signal of it.
  const wasFocused = useRef(focused);
  useEffect(() => {
    if (focused && !wasFocused.current) source.reread();
    wasFocused.current = focused;
  }, [focused, source]);
  const now = useNow();
  const [draft, setDraft] = useState('');
  // The line the report is about and its sender. Kept after the sheet closes, so it does not change while it
  // slides away.
  const [reported, setReported] = useState<{ id: string; userId: string; name: string }>();
  const [reporting, setReporting] = useState(false);
  const report = useReportMember();
  // With the name it was sent about: another line may be reported while the confirmation shows.
  const [filed, setFiled] = useState<{ outcome: Filed; name: string }>();
  const [blocked, setBlocked] = useState(false);
  // As in 1:1: the lines held here are still the blocked member's, so leave once the confirmation has gone.
  // Never under an open report on another member's line.
  const leave = blocked && filed === undefined && !reporting && focused;
  useEffect(() => {
    if (leave) router.dismissTo('/chats');
  }, [leave, router]);

  if (query.status === 'notFound') return <NotFoundRoute />;
  if (query.status !== 'ready') {
    return (
      <ThreadFallback
        error={query.status === 'error' ? query.error : null}
        retrying={query.status === 'error' && query.retrying}
        onRetry={retry}
        onBack={onBack}
        reference={REF}
      />
    );
  }
  const { conversation } = query;
  const trip = conversation.trip;
  const departureAt = new Date(trip.departureAt);
  const open = conversation.state === 'open';
  const refusal = query.refusal === null ? undefined : errorText(query.refusal, REF);
  const openTrip = () => router.push(`/trip/${trip.id}`);
  const closeSheet = () => {
    report.reset();
    setReporting(false);
  };
  const sendReport = async (submission: ReportSubmission) => {
    if (reported === undefined) return;
    const outcome = await report.submit(reported.userId, submission, reported.id);
    if (outcome === null || outcome === 'failed') return;
    setReporting(false);
    setFiled({ outcome, name: reported.name });
    if (outcome === 'sent_blocked') setBlocked(true);
  };
  const screen = (
    <ConversationScreen
      other={{ name: groupTitle(conversation, t), verified: false }}
      people={conversation.members.map(fullName)}
      trip={{ direction: trip.direction, campusCode: trip.campus.code, departureAt }}
      side={conversation.role}
      messages={chatMessages(
        conversation.role,
        query.messages,
        query.pending,
        t('chat.message.removed'),
        null,
        { unnamed: t('chats.group.member') },
      )}
      now={now}
      quickReplies={open && quickRepliesOpen({ departureAt, arrived: OVER.has(trip.status), now })}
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
      onOpenPerson={openTrip}
      onOpenTrip={openTrip}
      onReport={(id) => {
        if (reporting) return;
        const sender = query.messages.find((m) => String(m.id) === id)?.sender;
        if (!sender) return;
        setReported({ id, userId: sender.id, name: fullName(sender) });
        setReporting(true);
      }}
      focused={focused}
      refusal={refusal === undefined ? undefined : t(refusal.key, refusal.params)}
      reconnecting={query.reconnecting}
      older={query.older}
      onLoadOlder={loadOlder}
    />
  );
  return (
    <View style={{ flex: 1 }}>
      {/* Behind the sheet the chat is out of a screen reader's reach, as in 1:1. */}
      <View style={{ flex: 1 }} {...(reporting ? hiddenFromAccessibility : {})}>
        {screen}
      </View>
      <ModalSheet
        visible={reporting}
        busy={report.status === 'sending'}
        onDismiss={closeSheet}
        testID="conversation-report-sheet"
      >
        {reported === undefined ? null : (
          <ReportSheet
            key={reported.id}
            subjectName={reported.name}
            status={report.status}
            canBlock={conversation.role === 'driver'}
            canAttachConversation
            groupLine
            onSubmit={(submission) => void sendReport(submission)}
            onClose={closeSheet}
          />
        )}
      </ModalSheet>
      <ReportFiled
        filed={filed?.outcome ?? null}
        name={filed?.name ?? ''}
        onDismiss={() => setFiled(undefined)}
      />
    </View>
  );
}
