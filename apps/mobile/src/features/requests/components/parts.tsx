// The pieces the Requests cards share (05 M13, the S8-Requests boards): the avatar beside the card's lines,
// above them at the large text sizes, the other member's full name with the Verified check kept with its
// last word (as TripRow, 07 §5.5), the Sent state pill (S0-97's
// `primaryContainer` pill with the clock, as the board draws "Waiting for invites" and "Pending"), and a
// Sent card's foot: a 1 dp line, then the action in red text, centred (S0-99, S0-107).
import type { ReactNode } from 'react';
import { useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import {
  AppButton,
  AppIcon,
  AppText,
  Avatar,
  breakAfterHyphens,
  STACK_AT,
  VerifiedBadge,
} from '../../../ui';
import type { OtherMember } from '../types';
import { useConnection } from '../../../lib/connection';

const NBSP = String.fromCharCode(0xa0);

/**
 * The avatar and the card's lines, the name first. At the usual sizes they sit side by side; from TripCard's
 * STACK_AT (Android 180 % and 200 %, iOS AX1 and up) the avatar stacks above the lines, which then have the
 * row's whole width, as the Foundations-Type board draws TripCard's driver row. Beside the avatar at 320 dp
 * and 2.0 the name's column was 168 dp, and its last word, the no-break space and the check (one unit, 07
 * §5.5) about 173 dp, so Android broke inside the word ("El H / addadine ✓", review B33-REQ-1). A text size,
 * not a layout event, so every card of a list has the same layout. `style` places the row in its card (To
 * answer's takes the width its chevron leaves).
 */
export function MemberRow(props: {
  member: OtherMember;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { member, children, style } = props;
  const theme = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= STACK_AT;
  return (
    <View
      testID="requests.member"
      style={[
        stacked
          ? { flexDirection: 'column', alignItems: 'flex-start', rowGap: theme.space['2'] }
          : { flexDirection: 'row', alignItems: 'flex-start', gap: theme.space['3'] },
        style,
      ]}
    >
      <Avatar name={member.name} photo={member.photo ?? null} />
      <View style={[stacked ? { alignSelf: 'stretch' } : { flex: 1 }, { gap: theme.space['1'] }]}>
        <MemberName member={member} />
        {children}
      </View>
    </View>
  );
}

/**
 * The name, read with "Verified" after it when earned, as the cards' names are joined. On a phone a Text
 * nested in another is a span of it, so the check inside the name cannot be read on its own: the name's
 * label says the word, and the check is always decorative. The drawn name may end a line after a hyphen
 * (TripCard's breakAfterHyphens; device, 320 dp at 2.0); the label keeps the name as typed.
 */
export function MemberName({ member }: { member: OtherMember }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const label = member.verified ? `${member.name}, ${t('common.verified')}` : member.name;
  return (
    <AppText role="cardTitle" accessibilityLabel={label} style={{ color: theme.colors.onSurface }}>
      {breakAfterHyphens(member.name)}
      {member.verified ? (
        <>
          {NBSP}
          <VerifiedBadge verified variant="inline" decorative />
        </>
      ) : null}
    </AppText>
  );
}

export function StatePill({ label }: { label: string }) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space['1'],
        backgroundColor: theme.colors.primaryContainer,
        borderRadius: theme.radius.full,
        paddingHorizontal: theme.space['2'],
        paddingVertical: theme.space['1'],
      }}
    >
      <AppIcon name="time" size="sm" color="onPrimaryContainer" />
      <AppText role="chip" style={{ color: theme.colors.onPrimaryContainer }}>
        {label}
      </AppText>
    </View>
  );
}

export function CardFoot(props: { label: string; onPress: () => void; busy: boolean }) {
  const theme = useAppTheme();
  const { offline } = useConnection();
  return (
    <View
      style={{
        marginTop: theme.space['3'],
        borderTopWidth: 1,
        borderTopColor: theme.colors.outlineVariant,
        alignItems: 'center',
      }}
    >
      <AppButton
        variant="destructiveText"
        label={props.label}
        onPress={props.onPress}
        loading={props.busy}
        disabled={offline}
      />
    </View>
  );
}
