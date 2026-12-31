// QuickReplies (07 §5.8; 05 §13.4, S0-120): the row of chips above the composer on trip day. Each chip is a
// button named by its words that sends its code at once; a 1 dp outline with the chat quick replies' 8 dp
// corner (radius.sm, tokens v1.3), the chip role, 32 dp high with a hitSlop that makes the target 48 dp, as
// ToggleChip does. The row scrolls sideways; each chip stays its own focus stop, so no reply needs a swipe.
// The caller gives the set for the member's side of the ride and when to show it (05 §13.4).
import { ScrollView, View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { AppText } from './AppText';
import { withAlpha } from './colour';
import { DISABLED, RIPPLE } from './state';

/** One reply: the code the server stores and its words, already translated. */
export interface QuickReply {
  code: string;
  label: string;
}

export interface QuickRepliesProps {
  replies: readonly QuickReply[];
  onSend: (code: string) => void;
  disabled?: boolean;
  testID?: string;
}

export function QuickReplies({
  replies,
  onSend,
  disabled = false,
  testID = 'quick-replies',
}: QuickRepliesProps) {
  const theme = useAppTheme();
  const height = theme.space['7']; // 32 dp, Material 3's chip
  const slop = (theme.size.touchMin - height) / 2;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      testID={testID}
      // As tall as its chips at any font size: a horizontal ScrollView otherwise grows and shrinks on the
      // column axis, taking half the free height or cutting the chips at large text (05 §14).
      style={{ flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={{
        alignItems: 'center',
        gap: theme.space['2'],
        paddingVertical: theme.space['2'],
        paddingHorizontal: theme.space['4'],
      }}
    >
      {replies.map((reply) => (
        <TouchableRipple
          key={reply.code}
          borderless
          onPress={() => onSend(reply.code)}
          disabled={disabled}
          rippleColor={withAlpha(theme.colors.onSurfaceVariant, RIPPLE)}
          accessibilityRole="button"
          accessibilityLabel={reply.label}
          accessibilityState={{ disabled }}
          hitSlop={{ top: slop, bottom: slop }}
          style={{ borderRadius: theme.radius.sm }}
        >
          <View
            testID={`${testID}-${reply.code}`}
            // A view in the same way at opacity 1, so dimming never moves its text (dimmed-wrapper.test.tsx).
            collapsable={false}
            style={{
              minHeight: height,
              minWidth: theme.size.touchMin,
              justifyContent: 'center',
              paddingHorizontal: theme.space['4'],
              borderRadius: theme.radius.sm,
              borderWidth: 1,
              borderColor: theme.colors.outline,
              opacity: disabled ? DISABLED : 1,
            }}
          >
            <AppText role="chip" style={{ color: theme.colors.onSurface }}>
              {reply.label}
            </AppText>
          </View>
        </TouchableRipple>
      ))}
    </ScrollView>
  );
}
