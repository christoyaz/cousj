// CountBadge (07 §5.7, §11.3, S0-62; 05 §4.6): Paper's Badge in the chip role with tabular figures (Paper
// sets its text at half the badge's size). `red` is the tab bar's and the bell's badge: error with onError
// numbers, 16 dp on Android and 18 pt on iOS (size.countBadge), "9+" at most; with a name ("3 new
// requests") it is read, without one it is hidden, because the tab or the bell it sits on reads the count
// ("Notifications, 3 unread"). `card` is a card's count with its words, "3 requests" (07 §5.5's driverTrip
// row), in the navy tint at the badges' height (size.badgeHeight), never capped, and read by its words.
// Both show nothing at 0. Both grow with the text (07 §3.3: scaling on; §5.7: a min-height that grows with
// the text): Paper's fixed height, its line height of size / fontScale and its
// one line are replaced by a min-height of the badge's size, the chip role's line height with the padding
// that centres it, and the chip role's iOS dynamicTypeRamp (B05b pass 2); the width floor grows with the
// scaled line, so a one-digit badge stays a circle (pass 2 round 2). A card takes no name: its words are
// its name (WCAG 2.5.3). On Android the red badge's number grows to 1.5 × at most, as the Android tab labels
// do (1.2 on a tab icon, issue 1418): at Android 200 % "9+" wrapped into a tall pill (B05b large text). 07 §3.3 did not list badges among
// its capped places; the student kept the cap on Wed 9 Dec 2026 and 07 §3.3 now lists it (decisions log Tue
// 1 Dec 2026). iOS and a card's words are not capped. The cap does not keep the badge off its icon: that is
// the tab bar's anchor.
import { tokens } from '@cousj/design-tokens';
import { Platform, useWindowDimensions } from 'react-native';
import { Badge } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { textStyle } from './AppText';
import { hiddenIf } from './state';

/** The largest count shown; above it the badge reads "9+" (07 §5.7). */
export const COUNT_MAX = 9;

/** The red badge's cap on Android, 07 §3.3's 1.5 × for the tab labels (kept for badges, see above). */
const RED_CAP_ANDROID = 1.5;

interface CountBadgeBase {
  count: number;
  testID?: string;
  /** A lower cap on the text's scale, where the badge sits on an icon (the tab bar). */
  maxScale?: number;
}

export type CountBadgeProps = CountBadgeBase &
  (
    | {
        variant?: 'red';
        /** The count in words, when nothing around the badge says it. */
        accessibilityLabel?: string;
      }
    | {
        /** Read by its visible words ("3 requests"), so it takes no name (07 §5.7; WCAG 2.5.3). */
        variant: 'card';
        accessibilityLabel?: never;
      }
  );

export function CountBadge(props: CountBadgeProps) {
  const { count, variant = 'red', testID = 'count-badge' } = props;
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  if (count <= 0) return null;
  const ios = Platform.OS === 'ios';
  const red = variant === 'red';
  const size = red ? theme.size.countBadge[ios ? 'ios' : 'android'] : theme.size.badgeHeight;
  const chip = textStyle('chip', ios ? 'ios' : 'android');
  // The role's line height, centred in the badge's size at 100 % by equal padding; above 100 % the line
  // grows and the badge with it.
  const line = chip.lineHeight ?? size;
  const padding = Math.max(0, (size - line) / 2);
  const cap = props.maxScale ?? (red && !ios ? RED_CAP_ANDROID : undefined);
  const scale = cap === undefined ? fontScale : Math.min(fontScale, cap);
  const words = red ? undefined : t('common.count.requests', { count });
  // A card's name is its words, whatever a caller passes.
  const name = red ? props.accessibilityLabel : words;
  const hidden = name === undefined;
  return (
    <Badge
      size={size}
      testID={testID}
      accessibilityLabel={name}
      {...hiddenIf(hidden)}
      numberOfLines={0}
      maxFontSizeMultiplier={cap}
      dynamicTypeRamp={ios ? tokens.font.role.chip.ios.dynamicTypeRamp : undefined}
      style={{
        ...chip,
        height: undefined,
        minHeight: size,
        minWidth: Math.max(size, line * scale + 2 * padding),
        paddingVertical: padding,
        borderRadius: theme.radius.full,
        fontVariant: ['tabular-nums'],
        backgroundColor: red ? theme.colors.error : theme.colors.primaryContainer,
        color: red ? theme.colors.onError : theme.colors.onPrimaryContainer,
        ...(red ? {} : { paddingHorizontal: theme.space['2'] }),
      }}
    >
      {words ??
        (count > COUNT_MAX ? t('common.count.overflow', { max: COUNT_MAX }) : String(count))}
    </Badge>
  );
}
