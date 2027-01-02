// M42's top bar (05 M42, S0-120; the M42 a11y annotations): Back, then the header, then More (⋯, which opens
// Report and Block, section 11). The header is one button that opens the person card (M35), read as one:
// "Karim Haddad, Verified, Monday 12 October, to CST 07:30". It shows the avatar (07's size.avatar.sm, 32 dp:
// 05 draws 36 dp, which 07 has no size for, so 07 wins, as the Chats row's 40 dp did), the full name with the
// check only when earned, and the trip under it ("Mon 12 Oct · To CST 07:30"). The trip opens M26 through
// the button's accessibility action "Show the trip" (05 S0-120 gives the trip line its own target; the
// annotations make the header one button: decisions log, B35 conversation screen). Pure: the caller gives
// `now` and the trip.
import { Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, AppText, Avatar, VerifiedBadge, type AvatarPhoto } from '../../../ui';
import { withAlpha } from '../../../ui/colour';
import { RIPPLE, hiddenFromAccessibility } from '../../../ui/state';
import { tripDay } from '../../trip';
import { StackedAvatars } from './StackedAvatars';

/** The conversation's trip as the header writes it. */
export interface ChatTrip {
  direction: 'to_campus' | 'from_campus';
  /** `campuses.code`, from the campus row (never hard-coded). */
  campusCode: string;
  departureAt: Date;
}

export interface ChatHeaderProps {
  /** The other member's full name (05 §4.3 Names). */
  name: string;
  /** Their photo, when the read says there is one (X1). */
  photo?: AvatarPhoto | null;
  /** The read model's `verified` (S0-35): the check only when true. */
  verified: boolean;
  /** A trip group (B92): the others' names, stacked; `name` is then its title. */
  people?: readonly string[];
  trip: ChatTrip;
  /** The caller's clock, for "Today" and "Tomorrow". */
  now: Date;
  onBack: () => void;
  /** Opens the person card (M35). */
  onOpenPerson: () => void;
  /** Opens the trip (M26). */
  onOpenTrip: () => void;
  /** Opens the menu with Report and Block; without it no button is drawn. */
  onMore?: () => void;
  testID?: string;
}

const OPEN_TRIP = 'openTrip';

export function ChatHeader({
  name,
  photo = null,
  verified,
  people,
  trip,
  now,
  onBack,
  onOpenPerson,
  onOpenTrip,
  onMore,
  testID = 'chat-header',
}: ChatHeaderProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  const values = { campusCode: trip.campusCode, time: formatTime(trip.departureAt) };
  const toCampus = trip.direction === 'to_campus';
  const day = { ...values, date: tripDay(t, trip.departureAt, now) };
  const spokenDay = { ...values, date: tripDay(t, trip.departureAt, now, true) };
  const line = toCampus ? t('chat.header.trip.to', day) : t('chat.header.trip.from', day);
  const spoken = toCampus
    ? t('chat.header.trip.to.a11y', spokenDay)
    : t('chat.header.trip.from.a11y', spokenDay);
  const label = [name, verified ? t('common.verified') : undefined, spoken]
    .filter((part) => part !== undefined)
    .join(', ');
  const ripple = withAlpha(theme.colors.onSurface, RIPPLE);

  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space['1'],
        paddingTop: top,
        // 64 dp of bar under the status bar (M42).
        minHeight: top + theme.size.avatarLg,
        paddingHorizontal: theme.space['1'],
        backgroundColor: theme.colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.outlineVariant,
      }}
    >
      <AppIconButton
        icon="back"
        accessibilityLabel={t('common.back.a11y')}
        onPress={onBack}
        testID={`${testID}-back`}
      />
      <Pressable
        onPress={onOpenPerson}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityActions={[{ name: OPEN_TRIP, label: t('chat.header.trip.action') }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === OPEN_TRIP) onOpenTrip();
        }}
        testID={`${testID}-person`}
        android_ripple={{ color: ripple }}
        style={({ pressed }) => ({
          flex: 1,
          minHeight: theme.size.touchMin,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['3'],
          paddingVertical: theme.space['1'],
          borderRadius: theme.radius.sm,
          backgroundColor: pressed && Platform.OS === 'ios' ? ripple : undefined,
        })}
      >
        {people === undefined ? (
          <Avatar name={name} photo={photo} size="sm" testID={`${testID}-avatar`} />
        ) : (
          <StackedAvatars names={people} />
        )}
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <AppText role="cardTitle" numberOfLines={2} style={{ flexShrink: 1 }}>
              {name}
            </AppText>
            {verified ? (
              // Outside the name, so a cut name keeps its check (ConversationRow's way); the button's
              // name says "Verified".
              <AppText
                role="cardTitle"
                {...hiddenFromAccessibility}
                style={{ flexShrink: 0, marginStart: theme.space['1'] }}
              >
                <VerifiedBadge verified variant="inline" decorative />
              </AppText>
            ) : null}
          </View>
          <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
            {line}
          </AppText>
        </View>
      </Pressable>
      {onMore === undefined ? null : (
        <AppIconButton
          icon="overflow"
          accessibilityLabel={t('chat.header.more.a11y')}
          onPress={onMore}
          testID={`${testID}-more`}
        />
      )}
    </View>
  );
}
