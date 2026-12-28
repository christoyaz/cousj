// ChatBubble (07 §5.8, S0-120; 05 M42): one message. Mine sits at the end in the navy tint
// (primaryContainer / onPrimaryContainer) with a 4 dp end-bottom corner, theirs at the start in the received
// grey (ext.chatBubbleTheirs / onSurface); radius 20, at most 80 % of the width, the text in the body role
// and wrapped, plain text only (no link detection, no markup). The time sits under the bubble in the caption
// role, with my message's state after it: the clock while sending, the check once sent, the double check in
// the primary ink once the other member read it (B35 part 3d), the error mark when it failed, with Retry under
// it as a button of its own. A quick reply (QuickReplyBubble) adds its icon. The
// bubble is one focusable element read "Karim Haddad, 07:21: I'm at the pickup" (07 §9.2), then the state.
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { AppButton } from './AppButton';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';
import { hiddenFromAccessibility } from './state';

export type MessageState = 'sending' | 'sent' | 'read' | 'failed';

const STATE = {
  sending: { icon: 'time', color: 'onSurfaceVariant' },
  sent: { icon: 'accept', color: 'onSurfaceVariant' },
  read: { icon: 'message.read', color: 'primary' },
  failed: { icon: 'status.error', color: 'error' },
} as const;

const REPORT_ACTION = 'report';

export interface ChatBubbleProps {
  /** The message, or the quick reply's words, already translated. */
  text: string;
  /** The sender's full name, or "You" on mine, already translated. */
  author: string;
  /** The Beirut time, "07:21". */
  time: string;
  mine: boolean;
  quickReply?: boolean;
  /** Mine only. */
  state?: MessageState;
  /** Mine and failed: sends it again. */
  onRetry?: () => void;
  /** Theirs: opens the report of this message, by a long press or the accessibility action (05 M42). */
  onReport?: () => void;
  testID?: string;
}

export function ChatBubble({
  text,
  author,
  time,
  mine,
  quickReply = false,
  state,
  onRetry,
  onReport,
  testID = 'chat-bubble',
}: ChatBubbleProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const shown = mine ? state : undefined;
  const ink = mine ? theme.colors.onPrimaryContainer : theme.colors.onSurface;
  const names = {
    sending: t('chat.message.sending'),
    sent: t('chat.message.sent'),
    read: t('chat.message.read'),
    failed: t('chat.message.failed'),
  };
  const label = t('chat.message.a11y', { name: author, time, message: text });
  const spoken = shown === undefined ? label : `${label}, ${names[shown]}`;
  const body = {
    maxWidth: '80%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space['2'],
    paddingVertical: theme.space['2'],
    paddingHorizontal: theme.space['3'],
    borderRadius: theme.radius.lg,
    ...(mine
      ? { borderBottomEndRadius: theme.radius.xs }
      : { borderBottomStartRadius: theme.radius.xs }),
    backgroundColor: mine ? theme.colors.primaryContainer : theme.colors.chatBubbleTheirs,
  } as const;
  const content = (
    <>
      {quickReply ? (
        <View testID={`${testID}-quick-reply`}>
          <AppIcon name="quickReply" size="sm" color={mine ? 'onPrimaryContainer' : 'onSurface'} />
        </View>
      ) : null}
      <AppText role="body" style={{ color: ink, flexShrink: 1 }}>
        {text}
      </AppText>
    </>
  );
  return (
    <View testID={testID} style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
      {onReport === undefined ? (
        <View accessible accessibilityRole="text" accessibilityLabel={spoken} style={body}>
          {content}
        </View>
      ) : (
        // Not focusable: on Android a focusable Pressable is a tap target that does nothing.
        <Pressable
          accessible
          focusable={false}
          onLongPress={onReport}
          accessibilityActions={[{ name: REPORT_ACTION, label: t('chat.message.report') }]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === REPORT_ACTION) onReport();
          }}
          accessibilityRole="text"
          accessibilityLabel={spoken}
          // The press area is 48 dp; the bubble inside keeps its own height (M42).
          style={{
            maxWidth: body.maxWidth,
            minWidth: theme.size.touchMin,
            minHeight: theme.size.touchMin,
            justifyContent: 'center',
            alignItems: 'flex-start',
          }}
        >
          <View testID={`${testID}-body`} style={[body, { maxWidth: '100%' }]}>
            {content}
          </View>
        </Pressable>
      )}
      <View
        {...hiddenFromAccessibility}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['1'],
          paddingTop: theme.space['1'],
        }}
      >
        <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
          {time}
        </AppText>
        {shown === undefined ? null : (
          <View testID={`${testID}-${shown}`}>
            <AppIcon name={STATE[shown].icon} size="sm" color={STATE[shown].color} />
          </View>
        )}
      </View>
      {shown === 'failed' && onRetry !== undefined ? (
        <AppButton
          variant="text"
          label={t('chat.message.retry')}
          onPress={onRetry}
          testID={`${testID}-retry`}
        />
      ) : null}
    </View>
  );
}
