// One matching passenger pin in M28's sheet (05 M28 as amended by S0-104; 07 §5.13; 08 V-9; M28 part P3): the
// initials, the full name with the ✓ when `verified` (nothing when not), "{{area}} · by {{time}}" (or "from" for a
// passenger who leaves at a time), "Adds about {{n}} min" (the cheap estimate, in buckets: never an exact figure),
// and "Invited" with a check when the driver's own invite from this pin is pending. The note shows at full height
// only. The whole row is one button, 48 dp at least, that selects it; the screen reader hears it in one label.
// No role, no faculty, no point. Read only: the Invite action is part P4's.
import type { PassengerPin } from '@cousj/api-client';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppIcon, AppText, Avatar, VerifiedBadge } from '../../../ui';
import { detourMinutes, pinTime } from '../find-passengers';

// As PersonRow draws a name (S0-34): a no-break space keeps the check with the name's last word.
const NBSP = String.fromCharCode(0xa0);

export interface PassengerPinRowProps {
  pin: PassengerPin;
  selected: boolean;
  /** The note's excerpt is shown (the sheet at full height). */
  showNote: boolean;
  onSelect: () => void;
  testID: string;
}

export function PassengerPinRow({
  pin,
  selected,
  showNote,
  onSelect,
  testID,
}: PassengerPinRowProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const name = `${pin.passenger.firstName} ${pin.passenger.lastName}`;
  const area = pin.area.locality ?? t('trip.passengers.area.unknown');
  const time = pinTime(pin);
  const line =
    pin.timeKind === 'arrive_by'
      ? t('trip.passengers.row.arriveBy', { area, time })
      : t('trip.passengers.row.departAt', { area, time });
  const note = pin.note?.trim() ?? '';
  const detour = t('trip.passengers.detour', { minutes: detourMinutes(pin.estDetourS) });
  const label = [
    pin.passenger.verified ? t('person.row.verified.a11y', { name }) : name,
    line,
    detour,
    ...(pin.invited ? [t('trip.passengers.invited')] : []),
  ].join('. ');
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onSelect}
      style={{
        minHeight: theme.size.touchMin,
        minWidth: theme.size.touchMin,
        paddingVertical: theme.space['2'],
        paddingHorizontal: theme.space['4'],
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space['3'],
        borderRadius: theme.radius.md,
        // Lighter than the initials' circle, which would vanish on its own colour (M28).
        backgroundColor: selected ? theme.colors.chatBubbleTheirs : theme.colors.surface,
      }}
    >
      <Avatar name={name} />
      <View style={{ flex: 1 }}>
        {/* The detour ends the top line, and wraps under the name when large text needs the room. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.space['2'] }}>
          <AppText role="cardTitle" style={{ color: theme.colors.onSurface }}>
            {name}
            {pin.passenger.verified ? (
              <>
                {NBSP}
                <VerifiedBadge verified variant="inline" decorative />
              </>
            ) : null}
          </AppText>
          <AppText
            testID={`${testID}-detour`}
            role="secondary"
            style={{ marginStart: 'auto', color: theme.colors.onSurfaceVariant }}
          >
            {detour}
          </AppText>
        </View>
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {line}
        </AppText>
        {pin.invited ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['1'] }}>
            <AppIcon name="accept" size="sm" color="primary" />
            <AppText role="secondary" style={{ color: theme.colors.primary }}>
              {t('trip.passengers.invited')}
            </AppText>
          </View>
        ) : null}
        {showNote && note !== '' ? (
          <AppText
            testID={`${testID}-note`}
            role="secondary"
            numberOfLines={2}
            style={{ color: theme.colors.onSurface }}
          >
            {note}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}
