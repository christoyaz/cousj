// The conversation's messages (05 M42, S0-120; 07 §5.8): oldest first, a day separator before each Beirut
// day ("Yesterday", "Today", else "Mon 5 Oct", 05 §4.3), read as a header so a screen reader can jump by
// day. Each message is a ChatBubble with the Beirut time; theirs carries the other member's full name (07
// §8.2), mine reads "You". A quick reply is written in the words of the sender's side (05 §13.4); a body is
// plain text. No message: the empty line of 05 M42 S-EMPTY. Pure: the screen gives the messages and `now`.
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { calendarDaysBetween, formatDate, formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppText, ChatBubble, EmptyState, type MessageState } from '../../../ui';
import { hiddenFromAccessibility } from '../../../ui/state';
import { quickReplyKey, type QuickReplyCode, type RideSide } from '../quick-replies';

/** One message as the screen holds it (05 M42's `list_messages`, plus the state of my own sends). */
export interface ChatMessage {
  id: string;
  /** ISO 8601 instant. */
  at: string;
  mine: boolean;
  /** The sender's full name, shown over their bubble in a trip group (B92). */
  author?: string;
  /** The sender's side of the ride. */
  side: RideSide;
  body: string | null;
  quickReplyCode: QuickReplyCode | null;
  state: MessageState;
  /** The other member's own message, still shown: it can be reported on its own. */
  reportable?: boolean;
}

export interface MessageThreadProps {
  /** Oldest first. */
  messages: readonly ChatMessage[];
  /** The other member's full name. */
  otherName: string;
  now: Date;
  onRetry?: (id: string) => void;
  onReport?: (id: string) => void;
}

export function MessageThread({ messages, otherName, now, onRetry, onReport }: MessageThreadProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  if (messages.length === 0) {
    return <EmptyState icon="tab.chats" text={t('chat.empty')} testID="message-thread-empty" />;
  }
  const dayLabel = (at: Date) => {
    const ago = calendarDaysBetween(at, now);
    return ago === 0
      ? t('common.day.today')
      : ago === 1
        ? t('common.day.yesterday')
        : formatDate(at);
  };
  const rows: ReactNode[] = [];
  let lastDay: string | undefined;
  for (const message of messages) {
    const at = new Date(message.at);
    const day = dayLabel(at);
    if (day !== lastDay) {
      lastDay = day;
      rows.push(
        <View key={`day-${message.id}`} style={{ alignItems: 'center' }}>
          <AppText
            role="caption"
            accessibilityRole="header"
            style={{
              color: theme.colors.onSurfaceVariant,
              backgroundColor: theme.colors.chatBubbleTheirs,
              borderRadius: theme.radius.full,
              overflow: 'hidden',
              paddingVertical: theme.space['1'],
              paddingHorizontal: theme.space['3'],
            }}
          >
            {day}
          </AppText>
        </View>,
      );
    }
    const retry = onRetry;
    if (!message.mine && message.author !== undefined) {
      // Over the bubble for the eye; the bubble's own name already says who wrote it.
      rows.push(
        <AppText
          key={`author-${message.id}`}
          role="caption"
          {...hiddenFromAccessibility}
          style={{ color: theme.colors.onSurfaceVariant, marginBottom: -theme.space['2'] }}
        >
          {message.author}
        </AppText>,
      );
    }
    rows.push(
      <ChatBubble
        key={message.id}
        text={
          message.quickReplyCode === null
            ? (message.body ?? '')
            : t(quickReplyKey(message.quickReplyCode, message.side))
        }
        author={message.mine ? t('chat.message.you') : (message.author ?? otherName)}
        time={formatTime(at)}
        mine={message.mine}
        quickReply={message.quickReplyCode !== null}
        state={message.state}
        onRetry={retry === undefined ? undefined : () => retry(message.id)}
        onReport={
          onReport === undefined || message.reportable !== true
            ? undefined
            : () => onReport(message.id)
        }
        testID={`message-${message.id}`}
      />,
    );
  }
  return <View style={{ gap: theme.space['3'], padding: theme.space['4'] }}>{rows}</View>;
}
