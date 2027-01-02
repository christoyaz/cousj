// ConversationRow (05 M14, S0-119 "two lines like a messaging app"; the S10-Chats board R2): one row of the
// Chats tab. The initials avatar (48 dp, as 05 asks and the board draws; grey on a read-only row), the
// other member's full name with the Verified
// check only when earned, kept after a cut name, and the time of the last message at the end of line 1;
// the last message on line 2, "You: " before mine, at the secondary size, semibold with the red CountBadge while unread; a read-only row greyed, starting
// "Read-only · " (still unread, it keeps the weight and the count, its texts grey). A 1 dp line
// under it. The whole row is one button read as one ("Karim Haddad, Verified, 1 unread, I'll be at
// the bus stop at 07:40, 07:12"). It takes preformatted strings: the Chats screen (M14) formats the
// time ("07:12", "Yesterday", "Fri") and writes a quick reply in the sender's words.
import { tokens } from '@cousj/design-tokens';
import { Platform, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppText, Avatar, CountBadge, VerifiedBadge, type AvatarPhoto } from '../../../ui';
// The press feedback of src/ui's rows (07 §3.8: the ripple at 12 % of the content colour), shared, not copied.
import { withAlpha } from '../../../ui/colour';
import { RIPPLE, hiddenFromAccessibility } from '../../../ui/state';
import { StackedAvatars } from './StackedAvatars';

export interface ConversationRowProps {
  /** The other member's full name (05 §4.3 Names). */
  name: string;
  photo?: AvatarPhoto | null;
  /** The read model's `other_member.verified` (S0-35): the check only when true. */
  verified: boolean;
  /** The time of the last message, preformatted: "07:12", "Yesterday", "Fri". */
  time: string;
  /** The last message as shown, already translated (a quick reply in the sender's words). */
  message: string;
  /** The last message is mine: "You: " before it. */
  mine: boolean;
  /** Unread messages; above 0 the row is bold with the red count. */
  unreadCount: number;
  /** The conversation's `state` is `read_only` (a Past row). */
  readOnly: boolean;
  /** A trip group (B92): the others' names, drawn as stacked initials in the avatar's place. */
  people?: readonly string[];
  onPress: () => void;
  testID?: string;
}

export function ConversationRow({
  name,
  photo = null,
  verified,
  time,
  message,
  mine,
  unreadCount,
  readOnly,
  people,
  onPress,
  testID = 'conversation-row',
}: ConversationRowProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const unread = unreadCount > 0;
  const mineShown = mine ? t('chats.row.fromYou', { message }) : message;
  const line2 = readOnly ? t('chats.row.readOnly', { message: mineShown }) : mineShown;
  const label = [
    name,
    verified ? t('common.verified') : undefined,
    unread ? t('chats.row.unread.a11y', { count: unreadCount }) : undefined,
    line2,
    time,
  ]
    .filter((part) => part !== undefined)
    .join(', ');
  const ripple = withAlpha(theme.colors.onSurface, RIPPLE);
  const ink = theme.colors.onSurface;
  const muted = theme.colors.onSurfaceVariant;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      // Android draws the ripple; iOS, which has none, the same colour while pressed (as Paper's
      // TouchableRipple does on iOS).
      android_ripple={{ color: ripple }}
      style={({ pressed }) => ({
        minHeight: tokens.layout.listRowTwoLine,
        minWidth: theme.size.touchMin,
        paddingStart: theme.space['4'],
        paddingEnd: theme.space['4'],
        backgroundColor: pressed && Platform.OS === 'ios' ? ripple : undefined,
      })}
    >
      <View
        style={{
          minHeight: tokens.layout.listRowTwoLine,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['3'],
          paddingVertical: theme.space['5'], // about 90 dp a row (M14)
          borderBottomWidth: 1,
          // The board's line is #ECECF2, which is no token: outlineVariant, as NotificationRow's.
          borderBottomColor: theme.colors.outlineVariant,
        }}
      >
        {people === undefined ? (
          <Avatar
            name={name}
            photo={photo}
            size="row"
            muted={readOnly}
            testID={`${testID}-avatar`}
          />
        ) : (
          <StackedAvatars names={people} />
        )}
        <View style={{ flex: 1, gap: theme.space['1'] }}>
          <View
            testID={`${testID}-line1`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}
          >
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
              <AppText
                role="cardTitle"
                numberOfLines={1}
                testID={`${testID}-name`}
                style={{ flexShrink: 1, color: readOnly ? muted : ink }}
              >
                {name}
              </AppText>
              {verified ? (
                // Outside the name, so a cut name keeps its check; inside a text of the name's role,
                // so it grows with the text (TripRow's way). The row's name says "Verified".
                <AppText
                  role="cardTitle"
                  testID={`${testID}-verified`}
                  {...hiddenFromAccessibility}
                  style={{ flexShrink: 0, marginStart: theme.space['1'] }}
                >
                  <VerifiedBadge verified variant="inline" decorative />
                </AppText>
              ) : null}
            </View>
            {/* Times use tabular figures (07 §3.3); navy while unread, as the board draws it, and grey
                on a read-only row like its other texts. */}
            <AppText
              role="caption"
              testID={`${testID}-time`}
              style={{
                color: unread && !readOnly ? theme.colors.primary : muted,
                fontVariant: ['tabular-nums'],
              }}
            >
              {time}
            </AppText>
          </View>
          <View
            testID={`${testID}-line2`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}
          >
            <AppText
              // The secondary size, so the message never reads bigger than the name (M14).
              role={unread ? 'sectionTitle' : 'secondary'}
              // A message, not a heading: the role is borrowed for its weight only.
              accessibilityRole="text"
              numberOfLines={1}
              testID={`${testID}-message`}
              style={{ flex: 1, color: unread && !readOnly ? ink : muted }}
            >
              {line2}
            </AppText>
            {/* The row's name reads the count, so the badge takes no name and stays hidden. */}
            <CountBadge count={unreadCount} testID={`${testID}-unread`} />
          </View>
        </View>
      </View>
    </Pressable>
  );
}
