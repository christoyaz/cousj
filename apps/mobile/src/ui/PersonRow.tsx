// PersonRow (07 §5.13; S0-19, S0-20, S0-34 to S0-36, S0-38; B31): another member in a ride context. The
// avatar, the full name in the cardTitle role (titleMedium on Android), never shortened here: it wraps and
// has no line limit, and the label reads it whole; then the Verified check right after the name, kept with
// its last word, only when the read model's `verified` is true, and nothing in its place when it is false
// (no "New" tag). No role and no faculty: the props have neither. With onPress it is one button, at least
// 48 dp, with a chevron, that opens the person card (M35); without it, one text read as the row. X1's car
// line and X4's counts join it behind their flags. The TripCard's driver row is its own (07 §5.5).
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';
import { Avatar, type AvatarPhoto } from './Avatar';
import { withAlpha } from './colour';
import { hiddenFromAccessibility, RIPPLE } from './state';
import { VerifiedBadge } from './VerifiedBadge';

// As TripCard draws its driver's name (copied, so TripCard is left as it is): a no-break space keeps the
// check with the name's last word, and a zero-width space after each hyphen (U+002D, U+2010) lets Android
// end a line there, which its line breaker never does on its own (TripCard's device proof, Wed 2 Dec).
// Only the drawn text: the label and the avatar keep the name as typed.
const NBSP = String.fromCharCode(0xa0);
const ZWSP = String.fromCharCode(0x200b);
const breakAfterHyphens = (name: string) => name.replace(/[-‐]/g, `$&${ZWSP}`);

export interface PersonRowProps {
  /** The member's full name, from the ride-context read model. */
  name: string;
  /** The read model's `verified` (03 DL-19, 02 §5.5). */
  verified: boolean;
  /** Opens the ride-context person card (M35); without it the row is not a button. */
  onPress?: () => void;
  testID?: string;
  /** Drawn in the avatar's place (M26's driver sheet: the stop's number). It is not read. */
  leading?: ReactNode;
  /** Their photo, when the read says there is one (X1). */
  photo?: AvatarPhoto | null;
}

export function PersonRow({
  name,
  verified,
  onPress,
  testID = 'person-row',
  leading,
  photo = null,
}: PersonRowProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const label = verified ? t('person.row.verified.a11y', { name }) : name;
  const style = {
    minHeight: theme.size.touchMin,
    minWidth: theme.size.touchMin,
    justifyContent: 'center',
    paddingVertical: theme.space['2'],
    paddingStart: theme.space['4'],
    paddingEnd: theme.space['4'],
  } as const;

  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
      {leading === undefined ? (
        <Avatar name={name} photo={photo} testID={`${testID}-avatar`} />
      ) : (
        <View {...hiddenFromAccessibility}>{leading}</View>
      )}
      <View style={{ flex: 1 }}>
        <AppText role="cardTitle" style={{ color: theme.colors.onSurface }}>
          {breakAfterHyphens(name)}
          {verified ? (
            <>
              {NBSP}
              <VerifiedBadge verified variant="inline" decorative />
            </>
          ) : null}
        </AppText>
      </View>
      {onPress === undefined ? null : <AppIcon name="chevron.next" />}
    </View>
  );

  if (onPress === undefined) {
    return (
      <View
        testID={testID}
        accessible
        accessibilityRole="text"
        accessibilityLabel={label}
        style={style}
      >
        {content}
      </View>
    );
  }
  return (
    <TouchableRipple
      testID={testID}
      onPress={onPress}
      rippleColor={withAlpha(theme.colors.onSurface, RIPPLE)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t('person.open.a11yHint')}
      style={style}
    >
      {content}
    </TouchableRipple>
  );
}
