// NotificationRow (05 M43, S0-121; the S10-Inbox board): one row of the notifications inbox, on the page's
// white with no tinted background. A 40 dp disc for the kind (the neutral tone, or the teal wash with the
// teal glyph for good news only), the title on one full-width line, the second line with the description
// (an ellipsis if long) and the time at its end, and the navy dot centred at the row's end while the row is
// new, with the title in the stronger cardTitle weight; plain the next time. A message staff wrote has lines of its
// own under the second line, never cut. A 1 dp line under the row. The whole
// row is one button read as one ("Unread, Maya Khoury asks for a seat, Mon 12 Oct · to CST, 07:05"). It
// takes preformatted strings: the inbox screen writes them.
import { tokens } from '@cousj/design-tokens';
import type { AppIconName } from '@cousj/design-tokens/icons';
import { View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';
import { withAlpha } from './colour';
import { RIPPLE, hiddenFromAccessibility } from './state';

export interface NotificationRowProps {
  icon: AppIconName;
  /** Good news: the teal disc and glyph (S0-121: "the teal check only for good news"). */
  goodNews?: boolean;
  title: string;
  /** The second line, already translated; none leaves the time alone on it. */
  description?: string;
  /** The second line as read, when it differs ("Pickup between 07:39 and 07:43 …"). */
  descriptionSpoken?: string;
  /** A message written to the member, under the second line and never cut short. */
  message?: string;
  /** "07:05", "Yesterday", "Sun" or "Mon 5 Oct". */
  time: string;
  /** New when the inbox opened: the stronger title and the dot, for this visit. */
  unread: boolean;
  onPress: () => void;
  testID?: string;
}

export function NotificationRow({
  icon,
  goodNews = false,
  title,
  description,
  descriptionSpoken,
  message,
  time,
  unread,
  onPress,
  testID = 'notification-row',
}: NotificationRowProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const name = [
    unread ? t('notifications.row.unread.a11y') : undefined,
    title,
    descriptionSpoken ?? description,
    message,
    time,
  ]
    .filter((part) => part !== undefined)
    .join(', ');
  const secondary = { color: theme.colors.onSurfaceVariant };

  // Times use tabular figures (07 §3.3).
  const clock = (
    <AppText role="secondary" style={[secondary, { fontVariant: ['tabular-nums'] }]}>
      {time}
    </AppText>
  );
  return (
    <TouchableRipple
      onPress={onPress}
      rippleColor={withAlpha(theme.colors.onSurface, RIPPLE)}
      accessibilityRole="button"
      accessibilityLabel={name}
      testID={testID}
      style={{
        minHeight: tokens.layout.listRowTwoLine,
        minWidth: theme.size.touchMin,
        paddingStart: theme.space['4'],
        paddingEnd: theme.space['4'],
      }}
    >
      <View
        style={{
          minHeight: tokens.layout.listRowTwoLine,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['3'],
          paddingVertical: theme.space['4'],
          borderBottomWidth: 1,
          // The board's line is #ECECF2, which is no token: outlineVariant, as TripRow's.
          borderBottomColor: theme.colors.outlineVariant,
        }}
      >
        <View
          testID={`${testID}-disc`}
          {...hiddenFromAccessibility}
          style={{
            width: theme.size.avatarMd,
            height: theme.size.avatarMd,
            borderRadius: theme.radius.full,
            // Drawn #EBECF2 and #E8FAF7: elevation level3 and the teal wash.
            backgroundColor: goodNews ? theme.colors.tealWash : theme.colors.elevation.level3,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppIcon name={icon} color={goodNews ? 'success' : 'onSurface'} />
        </View>
        <View style={{ flex: 1, gap: theme.space['1'] }}>
          {/* With no second line the time ends the title's, so the row does not look half empty (M43). */}
          <View
            testID={`${testID}-headline`}
            style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space['2'] }}
          >
            <AppText
              role={unread ? 'cardTitle' : 'body'}
              // Alone beside the time it takes a second line, so large text does not cut it.
              numberOfLines={description === undefined ? 2 : 1}
              testID={`${testID}-title`}
              style={{ color: theme.colors.onSurface, flex: 1 }}
            >
              {title}
            </AppText>
            {description === undefined ? clock : null}
          </View>
          {description === undefined ? null : (
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space['2'] }}>
              <AppText role="secondary" numberOfLines={1} style={[secondary, { flex: 1 }]}>
                {description}
              </AppText>
              {clock}
            </View>
          )}
          {message === undefined ? null : (
            <AppText role="secondary" style={secondary}>
              {message}
            </AppText>
          )}
        </View>
        {/* A read row keeps the dot's place, so every time ends on one edge, as the board draws it. */}
        <View
          testID={`${testID}-dot`}
          {...hiddenFromAccessibility}
          style={{
            width: theme.space['2'],
            height: theme.space['2'],
            borderRadius: theme.radius.full,
            backgroundColor: unread ? theme.colors.primary : undefined,
          }}
        />
      </View>
    </TouchableRipple>
  );
}
