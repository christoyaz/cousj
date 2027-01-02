// M42, a conversation (05 M42, S0-120, S0-126; the M42 a11y annotations; B35), with typed props: it calls no
// server, reads no clock and holds no draft (the route part, with list_messages, send_message and the
// conversation: topic, comes with the chat database). Top to bottom: the top bar (ChatHeader); when the chat
// is read-only, the banner first after it ("This chat is read-only. It will be deleted on Wed 4 Nov.", or
// "Kept for a report." under a report, 05 M42) and nothing to write with; the thread, oldest first, scrolled
// to the newest; on trip day the quick replies of the member's side (the caller decides with
// quickRepliesOpen, T−60 until arrival); the composer. A new message from the other member is announced,
// politely and queued, while the screen is focused (05 M42 A11y): the messages already there when it opens
// and my own sends are not. The list is a plain ScrollView, not inverted, so a screen reader reads it in
// order (05 M42 A11y). Above the composer: a refusal of the server, worded by the route, and the
// "Reconnecting…" line (B35 part 3c). Above the thread, while older messages exist, "Show earlier messages",
// which a scroll to the top also presses; a page read there never jumps the view, nor is announced, and the
// view follows new messages only while it is at the bottom, or when I send (B35 part 3d).
import { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { looksLikePhoneNumber } from '../phone-tip';
import { formatDate, formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import {
  AppButton,
  AppText,
  ChatComposer,
  QuickReplies,
  StatusStrip,
  type AvatarPhoto,
} from '../../../ui';
import { useAnnounce } from '../../../ui/useAnnounce';
import { useTopOffset } from '../../../ui/RibbonFrame';
import { useBottomInset } from '../../../ui/useBottomInset';
import { ChatHeader, type ChatTrip } from '../components/ChatHeader';
import { MessageThread, type ChatMessage } from '../components/MessageThread';
import { quickReplyKey, quickReplySet, type QuickReplyCode, type RideSide } from '../quick-replies';
import { OfflineNotice } from '../../connection';

/** A scroll this close to the top reads the older page; this close to the bottom follows new messages. */
const EDGE = 120;

/** Why the chat is read-only (03 §3.15): the deletion date, or a hold for an open report. */
export type ChatReadOnly = { kept: false; deletesOn: Date } | { kept: true };

export interface ConversationScreenProps {
  /** The other member; a trip group's title (B92), with `people`. */
  other: { name: string; verified: boolean; photo?: AvatarPhoto | null };
  people?: readonly string[];
  trip: ChatTrip;
  /** The viewer's side of the ride: it picks the quick replies (05 §13.4). */
  side: RideSide;
  /** Oldest first. */
  messages: readonly ChatMessage[];
  now: Date;
  /** Show the quick replies: trip day, from T−60 until arrival (quickRepliesOpen). */
  quickReplies: boolean;
  readOnly: ChatReadOnly | null;
  draft: string;
  onChangeDraft: (text: string) => void;
  onSend: () => void;
  /** True while a send runs. */
  sending?: boolean;
  onQuickReply: (code: QuickReplyCode) => void;
  onRetry: (id: string) => void;
  /** A message of the other member is reported (05 M42). */
  onReport?: (id: string) => void;
  onBack: () => void;
  onOpenPerson: () => void;
  onOpenTrip: () => void;
  onMore?: () => void;
  /** False while another screen covers this one: nothing is announced then. */
  focused?: boolean;
  /** Why the server refused the last send, already worded (B35 part 3c): an error strip above the composer. */
  refusal?: string;
  /** The topic has been away 5 s: the subtle "Reconnecting…" line (05 M42 S-OFF). */
  reconnecting?: boolean;
  /** Older messages beyond the thread (B35 part 3d): some, being read, a read that failed, or none. */
  older?: 'more' | 'loading' | 'failed' | 'none';
  onLoadOlder?: () => void;
}

export function ConversationScreen({
  other,
  people,
  trip,
  side,
  messages,
  now,
  quickReplies,
  readOnly,
  draft,
  onChangeDraft,
  onSend,
  sending = false,
  onQuickReply,
  onRetry,
  onReport,
  onBack,
  onOpenPerson,
  onOpenTrip,
  onMore,
  focused = true,
  refusal,
  reconnecting = false,
  older = 'none',
  onLoadOlder,
}: ConversationScreenProps) {
  const topOffset = useTopOffset();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const bottom = useBottomInset();
  const scroll = useRef<ScrollView>(null);
  useAnnounceIncoming(messages, other.name, focused);
  // iOS has no live region, so the connection line below is announced there
  useAnnounce(reconnecting && focused ? t('chat.reconnecting') : null);
  const follow = useFollow(messages, scroll);

  const codes = quickReplySet(side);
  const replies = codes.map((code) => ({ code, label: t(quickReplyKey(code, side)) }));
  const banner =
    readOnly === null
      ? undefined
      : readOnly.kept
        ? t('chat.readOnly.kept')
        : t('chat.readOnly.deletesOn', { date: formatDate(readOnly.deletesOn) });

  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={topOffset}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
      testID="conversation-screen"
    >
      <ChatHeader
        name={other.name}
        photo={people === undefined ? (other.photo ?? null) : null}
        verified={other.verified}
        people={people}
        trip={trip}
        now={now}
        onBack={onBack}
        onOpenPerson={onOpenPerson}
        onOpenTrip={onOpenTrip}
        onMore={onMore}
      />
      {banner === undefined ? null : (
        <View style={{ paddingHorizontal: theme.space['4'], paddingTop: theme.space['3'] }}>
          <StatusStrip
            kind="neutral"
            icon="status.info"
            text={banner}
            announce={false}
            testID="chat-read-only"
          />
        </View>
      )}
      <OfflineNotice />
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={follow.onContentSizeChange}
        onLayout={follow.onLayout}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
          follow.onScroll(event);
          if (older === 'more' && event.nativeEvent.contentOffset.y < EDGE) onLoadOlder?.();
        }}
        scrollEventThrottle={100}
        testID="conversation-thread"
      >
        {older === 'none' ? null : (
          <View style={{ alignItems: 'center', paddingTop: theme.space['2'] }}>
            {older === 'failed' ? (
              <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
                {t('chat.older.failed')}
              </AppText>
            ) : null}
            <AppButton
              variant="text"
              label={older === 'failed' ? t('common.tryAgain') : t('chat.older.load')}
              onPress={() => onLoadOlder?.()}
              loading={older === 'loading'}
              testID="conversation-older"
            />
          </View>
        )}
        <MessageThread
          messages={messages}
          otherName={other.name}
          now={now}
          onRetry={readOnly === null ? onRetry : undefined}
          onReport={onReport}
        />
      </ScrollView>
      {reconnecting ? (
        <AppText
          role="caption"
          accessibilityLiveRegion="polite"
          style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center' }}
          testID="chat-reconnecting"
        >
          {t('chat.reconnecting')}
        </AppText>
      ) : null}
      {readOnly === null ? (
        <View style={{ paddingBottom: bottom }}>
          {refusal === undefined ? null : (
            <View style={{ paddingHorizontal: theme.space['4'], paddingTop: theme.space['2'] }}>
              <StatusStrip kind="error" text={refusal} testID="chat-refusal" />
            </View>
          )}
          {looksLikePhoneNumber(draft) ? (
            <View style={{ paddingHorizontal: theme.space['4'], paddingTop: theme.space['2'] }}>
              <StatusStrip
                kind="neutral"
                icon="status.info"
                text={t('chat.composer.phoneTip')}
                testID="chat-phone-tip"
              />
            </View>
          ) : null}
          {quickReplies ? (
            <QuickReplies
              replies={replies}
              onSend={(code) => {
                follow.stick();
                const known = codes.find((item) => item === code);
                if (known !== undefined) onQuickReply(known);
              }}
              disabled={sending}
            />
          ) : null}
          <ChatComposer
            value={draft}
            onChangeText={onChangeDraft}
            onSend={() => {
              follow.stick();
              onSend();
            }}
            sending={sending}
          />
        </View>
      ) : (
        <View style={{ height: bottom }} />
      )}
    </KeyboardAvoidingView>
  );
}

/**
 * Keeps the view at the newest message while it is at the bottom (or I just sent), and keeps the messages in
 * view where they were when an older page grows the thread above them (B35 part 3d).
 */
function useFollow(messages: readonly ChatMessage[], scroll: React.RefObject<ScrollView | null>) {
  const atBottom = useRef(true);
  const offset = useRef(0);
  const height = useRef(0);
  const oldest = useRef<string | undefined>(undefined);
  const first = messages[0]?.id;
  return {
    stick: () => {
      atBottom.current = true;
    },
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
      offset.current = contentOffset.y;
      atBottom.current = contentSize.height - contentOffset.y - layoutMeasurement.height < EDGE;
    },
    // The keyboard makes the thread shorter: at the bottom, it stays at the bottom.
    onLayout: () => {
      if (atBottom.current) scroll.current?.scrollToEnd({ animated: false });
    },
    onContentSizeChange: (_width: number, next: number) => {
      const grown = next - height.current;
      const above = oldest.current !== undefined && first !== oldest.current;
      height.current = next;
      oldest.current = first;
      // An older page grew the thread above: hold the view, even where no scroll has moved it yet.
      if (above) {
        offset.current += grown;
        scroll.current?.scrollTo({ y: offset.current, animated: false });
      } else if (atBottom.current) scroll.current?.scrollToEnd({ animated: false });
    },
  };
}

/**
 * Says each new message from the other member, as its bubble reads ("Karim Haddad, 07:10: Leaving now."),
 * queued, while `focused`. Every id ever shown is remembered (review of B35: a send's temporary id that
 * becomes the server's, or a message that leaves the list, must neither hide their next message nor say an
 * older one again), so the messages of the first render, my own, and those that came while unfocused are
 * never said.
 */
function useAnnounceIncoming(messages: readonly ChatMessage[], name: string, focused: boolean) {
  const { t } = useTranslation();
  // Every id seen so far; undefined until the first render is seen.
  const seen = useRef<Set<string> | undefined>(undefined);
  useEffect(() => {
    const known = seen.current;
    seen.current = new Set([...(known ?? []), ...messages.map((message) => message.id)]);
    if (known === undefined || !focused) return;
    // Nothing above the oldest message already seen: an older page read above the thread is not news.
    const first = messages.findIndex((message) => known.has(message.id));
    for (const message of messages.slice(Math.max(first, 0))) {
      if (known.has(message.id)) continue;
      if (message.mine) continue;
      const text =
        message.quickReplyCode === null
          ? (message.body ?? '')
          : t(quickReplyKey(message.quickReplyCode, message.side));
      AccessibilityInfo.announceForAccessibilityWithOptions(
        t('chat.message.a11y', {
          name: message.author ?? name,
          time: formatTime(new Date(message.at)),
          message: text,
        }),
        { queue: true },
      );
    }
  }, [messages, name, focused, t]);
}
