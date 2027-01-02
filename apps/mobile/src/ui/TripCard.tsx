// TripCard (07 §5.5, 05 §4.6; S0-58, S0-63, S0-64, S0-65, S0-94; B30): the passenger's search result on
// M23, the `searchResult` variant, drawn in the results' outlined box (1 dp outlineVariant, radius 16).
// To a campus the first line is two columns: "Pickup" over the range (tripTime) and "Arrives by" over the
// driver's promise, both navy, the labels on one line and the times on one baseline; the columns wrap when
// they no longer fit side by side (read from their layout, no size threshold): the promise ends on the end
// edge while it shares the line and is start-aligned, under its own label, once wrapped. From a
// campus it is "Leaves CST 17:30". No arrow, no driver start time, no detour, no car, no weekly days, no
// role and no "≈", and no ride status line (a search result is not booked: it comes with the `upcoming`
// variant). Then a 1 dp line, inset by the card padding, and the driver row: the avatar,
// the full name on two lines at most with the Verified check kept with its last word (nothing when it is
// not earned); a name too long for two lines ends in "…" and the check sits after the cut text, so it is
// always seen, in the name's text size; the seats chip in a fixed place 12 dp before the chevron; from
// STACK_AT, or on a card narrower than narrowCard(), the avatar, the name and the chip stack. Two buttons: the card reads the times and the campus, which it does not show;
// the driver row reads the name, Verified and the seats.
// It takes the read model's instants and formats them itself (lib/time.ts): no server call here. With no
// onPress it is the sheet form, M26's peek (S0-66; B31): no box, and the times are text read as the card.
import { tokens } from '@cousj/design-tokens';
import { useState, type ReactNode } from 'react';
import {
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeSyntheticEvent,
  type TextLayoutEventData,
} from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { formatTime, formatTimeRange, pickupRange } from '../lib/time';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';
import { Avatar, type AvatarPhoto } from './Avatar';
import { withAlpha } from './colour';
import { hiddenFromAccessibility, RIPPLE } from './state';
import { VerifiedBadge } from './VerifiedBadge';

// A no-break space: keeps the check with the name's last word (§5.5).
const NBSP = String.fromCharCode(0xa0);
// A zero-width space in the tripTime role: it gives the promise's row the range's line and baseline.
const STRUT = String.fromCharCode(0x200b);
// The name as drawn: a zero-width space after each hyphen (U+002D, U+2010), so a line may end there.
// Android's line breaker never breaks after a hyphen (Minikin leaves it to automatic hyphenation, which
// React Native turns off), so "Christophe-Antoine" was one word and broke inside it (device, Wed 2 Dec).
// Not android_hyphenationFrequency: it would also hyphenate the other words of a name with English
// patterns. Only the drawn text: the spoken name, the avatar and every label keep the name as typed.
export const breakAfterHyphens = (name: string) => name.replace(/[-\u2010]/g, `$&${STRUT}`);
const LINE = 1; // the box's outline and the line above the driver row, 1 dp (S0-94; 07 §5.5)
// From this text size the driver row stacks (the Foundations-Type board, S0-65: "the name, then the seats
// chip" at AX2, Android 200 % and AX5): Android 180 % and iOS AX1 already left the name under 70 dp at
// 320 dp. A text size, not a layout event, so every card of a list keeps the chip in the same place (S0-63).
// The Requests cards stack their avatar from the same size (B33).
export const STACK_AT = 1.6;
// A card narrower than narrowCard(fontScale) stacks the driver row too, below STACK_AT (05 §14 at 320 dp;
// 07 §5.5; device proof fix3-03): at 100 % on a 320 dp screen the name column was about 90 dp, and the check
// after a cut name left its text 68 dp, broken inside the words ("Christop / he-Anto…"). The column must hold
// that check and a long word. The row's other parts are the outline, the padding, the avatar, the three gaps,
// the chip and the chevron: 198 dp at 100 %, as measured on the device at 320 and 411 dp, so 316 dp at 100 %.
// The words and the check are text, so they grow with the text size: at 130 % the threshold is 359 dp and a
// 360 dp screen's 328 dp card stacks (review B30, round 2). One value per list for a given text size, so the
// chip stays in the same place on every card (S0-63).
const CHIP_TEXT = 30; // the chip's text, "2 left", at 100 % (device, 320 and 411 dp)
// "Christophe-", about 90 dp in cardTitle at 100 % (device proof fix3-03), plus 6 dp: a line may end after
// the hyphen since the drawn name has a break there (breakAfterHyphens).
const LONG_WORD = 96;
// The parts that keep their size: outline, padding, avatar, gaps, the chip's padding, icon and gap, the
// chevron and the check's start margin.
const FIXED =
  2 * LINE +
  2 * tokens.layout.cardPadding +
  tokens.size.avatarMd +
  tokens.space['3'] +
  tokens.space['2'] +
  (2 * tokens.space['2'] + tokens.size.iconSm + tokens.space['1']) +
  tokens.space['3'] +
  tokens.size.iconMd +
  tokens.space['1'];
// The parts drawn as text: the chip's text, the long word and the check (an inline glyph of the name).
const TEXT = CHIP_TEXT + LONG_WORD + tokens.size.iconSm;
const narrowCard = (fontScale: number) => FIXED + fontScale * TEXT;

interface TripCardBase {
  /** The trip's campus, from the campuses table: `short_name` is read, `code` is shown. */
  campus: { shortName: string; code: string };
  /** The driver's full name and the read model's `verified`. */
  driver: { name: string; verified: boolean; photo?: AvatarPhoto | null };
  /** The seats chip's count; null draws no chip, as on a ride the member has booked (Home's next ride, S0-86). */
  seatsLeft: number | null;
  /** The server's cost share, as words (x3 §4.2); drawn under the times, with the note that it is indicative. */
  cost?: string;
  /** Opens the trip (M26); without it, the sheet form of M26's peek. */
  onPress?: () => void;
  /** Opens the person card (M35). */
  onDriverPress: () => void;
  /** The driver row alone, without the box or the times: M23's peek (05 §4.9). */
  rowOnly?: boolean;
  testID?: string;
  /** Inside a box that is already outlined (Home's next ride): no outline of its own, the presses stay. */
  embedded?: boolean;
}

export type TripCardProps = TripCardBase &
  (
    | {
        direction: 'to_campus';
        /** The pickup stop's `eta_at` (a prospect: `prospect_preview.pickup_eta_at`). */
        pickupEtaAt: Date;
        /** The pickup stop's `promised_at`; a prospect has none yet. */
        promisedPickupAt?: Date;
        /** The driver's promise, `latest_arrival_at`: never an estimate. */
        latestArrivalAt: Date;
      }
    | { direction: 'from_campus'; departsAt: Date }
  );

export function TripCard(props: TripCardProps) {
  const { campus, driver, seatsLeft, onPress, onDriverPress, testID = 'trip-card' } = props;
  const { rowOnly = false } = props;
  const boxed = onPress !== undefined && props.embedded !== true && !rowOnly;
  const theme = useAppTheme();
  const { t } = useTranslation();
  const ripple = withAlpha(theme.colors.onSurface, RIPPLE);
  const pad = tokens.layout.cardPadding;
  const { width: windowWidth, fontScale } = useWindowDimensions();
  // The card's width, from its layout. Until then it is seeded so the first frame is already right: M23 is
  // not built yet, so its list's margins are not known here; the seed is the window less the two screen
  // gutters (07 layout.gutter), and the layout event refines it.
  const [cardWidth, setCardWidth] = useState<number>();
  const width = cardWidth ?? windowWidth - 2 * tokens.layout.gutter;
  const stacked = fontScale >= STACK_AT || width < narrowCard(fontScale);
  // Where each column of the first line sits in it: a different y means the arrival column has wrapped.
  const [pickupY, setPickupY] = useState<number>();
  const [arrivalY, setArrivalY] = useState<number>();
  const wrapped = pickupY !== undefined && arrivalY !== undefined && pickupY !== arrivalY;
  // Whether the name and its check need more than the two lines shown: read from a hidden copy laid out
  // with no line limit, since a two-line text reports two lines at most, and on Android its last line
  // holds the rest of the name even when cut.
  const [cut, setCut] = useState(false);
  const onNameLayout = (event: NativeSyntheticEvent<TextLayoutEventData>) => {
    setCut(event.nativeEvent.lines.length > 2);
  };
  const yOf = (event: LayoutChangeEvent) => event.nativeEvent.layout.y;
  const caption = { color: theme.colors.onSurfaceVariant };
  // The times are navy, the range as the promise (the M23 board).
  const navy = { color: theme.colors.primary };

  // To a campus: the range and the promise; from a campus: the departure.
  const to =
    props.direction === 'to_campus'
      ? {
          range: pickupRange(props.pickupEtaAt, props.promisedPickupAt),
          arrival: formatTime(props.latestArrivalAt),
        }
      : undefined;
  const leaves = props.direction === 'from_campus' ? formatTime(props.departsAt) : undefined;
  const line =
    to === undefined
      ? t('trip.leavesCampus.a11y', { campus: campus.shortName, time: leaves })
      : t('trip.card.to.a11y', {
          pickup: t('trip.pickupRange.a11y', {
            from: formatTime(to.range.from),
            to: formatTime(to.range.to),
          }),
          arrival: t('trip.arrivesBy.a11y', { time: to.arrival }),
          campus: campus.shortName,
        });

  const { cost } = props;
  // The button's name replaces its texts for a screen reader, so it says the amount and the note too.
  const named =
    cost === undefined
      ? line
      : t('trip.card.cost.a11y', { line, cost, note: t('costShare.indicative') });
  const cardName = t('trip.card.a11y', { line: named });
  const shownName = breakAfterHyphens(driver.name);
  const driverName =
    seatsLeft === null
      ? driver.verified
        ? t('trip.card.driver.verifiedOnly.a11y', { name: driver.name })
        : driver.name
      : driver.verified
        ? t('trip.card.driver.verified.a11y', { name: driver.name, count: seatsLeft })
        : t('trip.card.driver.a11y', { name: driver.name, count: seatsLeft });

  return (
    <View
      testID={testID}
      onLayout={(event) => {
        setCardWidth(event.nativeEvent.layout.width);
      }}
      style={{
        borderWidth: boxed ? LINE : 0,
        borderColor: theme.colors.outlineVariant,
        borderRadius: boxed ? theme.radius.md : 0,
        backgroundColor: theme.colors.surface,
        overflow: 'hidden',
      }}
    >
      {rowOnly ? null : (
        <>
          <Times onPress={onPress} name={cardName} hint={t('trip.open.a11yHint')} ripple={ripple}>
            <View>
              {to === undefined ? (
                <AppText role="tripTime" style={navy}>
                  {t('trip.leavesCampus', { campusCode: campus.code, time: leaves })}
                </AppText>
              ) : (
                <View
                  testID={`${testID}-first-line`}
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    columnGap: theme.space['3'],
                    rowGap: theme.space['2'],
                  }}
                >
                  <View
                    testID={`${testID}-pickup`}
                    onLayout={(event) => {
                      setPickupY(yOf(event));
                    }}
                    style={{ flexShrink: 1, alignItems: 'flex-start' }}
                  >
                    <AppText role="caption" style={caption}>
                      {t('trip.pickupLabel')}
                    </AppText>
                    <AppText role="tripTime" style={navy}>
                      {formatTimeRange(to.range.from, to.range.to)}
                    </AppText>
                  </View>
                  {/* On the shared line the pair ends on the card's end edge (S0-64); once wrapped it is
                      start-aligned, the label over its own value (S0-65). */}
                  <View
                    testID={`${testID}-arrival`}
                    onLayout={(event) => {
                      setArrivalY(yOf(event));
                    }}
                    style={{ alignItems: wrapped ? 'flex-start' : 'flex-end' }}
                  >
                    <AppText role="caption" style={caption}>
                      {t('trip.arrivesBy')}
                    </AppText>
                    <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                      <AppText role="tripTime" {...hiddenFromAccessibility}>
                        {STRUT}
                      </AppText>
                      {/* The promise: sectionTitle's size and weight, read as text, not as a header. */}
                      <AppText
                        role="sectionTitle"
                        accessibilityRole="text"
                        style={[navy, { fontVariant: ['tabular-nums'] }]}
                      >
                        {to.arrival}
                      </AppText>
                    </View>
                  </View>
                </View>
              )}
              {cost === undefined ? null : (
                <View style={{ marginTop: theme.space['2'] }}>
                  <AppText role="body" style={{ color: theme.colors.onSurface }}>
                    {cost}
                  </AppText>
                  <AppText role="caption" style={caption}>
                    {t('costShare.indicative')}
                  </AppText>
                </View>
              )}
            </View>
          </Times>
          <View
            testID={`${testID}-divider`}
            style={{
              height: LINE,
              marginHorizontal: pad,
              backgroundColor: theme.colors.outlineVariant,
            }}
          />
        </>
      )}
      <TouchableRipple
        onPress={onDriverPress}
        rippleColor={ripple}
        accessibilityRole="button"
        accessibilityLabel={driverName}
        accessibilityHint={t('person.open.a11yHint')}
        style={{
          minHeight: theme.size.touchMin,
          minWidth: theme.size.touchMin,
          paddingHorizontal: pad,
          paddingVertical: theme.space['2'],
          justifyContent: 'center',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {/* One row at the usual sizes; at the large ones the avatar, the name on the row's whole width,
              then the chip, the chevron still at the end (07 §5.5, the Foundations-Type board). */}
          <View
            testID={`${testID}-driver`}
            style={
              stacked
                ? {
                    flex: 1,
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    rowGap: theme.space['2'],
                    marginEnd: theme.space['3'],
                  }
                : { flex: 1, flexDirection: 'row', alignItems: 'center' }
            }
          >
            <Avatar name={driver.name} photo={driver.photo ?? null} testID={`${testID}-avatar`} />
            <View
              testID={`${testID}-name`}
              style={[
                stacked ? { alignSelf: 'stretch' } : { flex: 1, marginStart: theme.space['3'] },
                driver.verified && cut ? { flexDirection: 'row', alignItems: 'flex-end' } : null,
              ]}
            >
              {driver.verified && cut ? (
                <>
                  {/* Cut to "…": the check leaves the text, right after it, and never shrinks (device
                      proof, B30), so the earned mark is always seen. It stays inside a text of the
                      name's role, as the inline check does, so it grows with the text alike. */}
                  <AppText
                    role="cardTitle"
                    numberOfLines={2}
                    style={{ flexShrink: 1, color: theme.colors.onSurface }}
                  >
                    {shownName}
                  </AppText>
                  <View
                    testID={`${testID}-verified`}
                    style={{ flexShrink: 0, marginStart: theme.space['1'] }}
                  >
                    <AppText role="cardTitle" {...hiddenFromAccessibility}>
                      <VerifiedBadge verified variant="inline" decorative />
                    </AppText>
                  </View>
                </>
              ) : (
                <AppText
                  role="cardTitle"
                  numberOfLines={2}
                  style={{ color: theme.colors.onSurface }}
                >
                  {shownName}
                  {driver.verified ? (
                    <>
                      {NBSP}
                      <VerifiedBadge verified variant="inline" decorative />
                    </>
                  ) : null}
                </AppText>
              )}
              {driver.verified ? (
                <AppText
                  testID={`${testID}-name-measure`}
                  role="cardTitle"
                  onTextLayout={onNameLayout}
                  {...hiddenFromAccessibility}
                  style={{ position: 'absolute', top: 0, start: 0, end: 0, opacity: 0 }}
                >
                  {shownName}
                  {NBSP}
                  <VerifiedBadge verified variant="inline" decorative />
                </AppText>
              ) : null}
            </View>
            {seatsLeft === null ? null : (
              <View
                testID={`${testID}-seats`}
                style={{
                  flexShrink: 0,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.space['1'],
                  minHeight: theme.size.badgeHeight,
                  paddingHorizontal: theme.space['2'],
                  marginStart: stacked ? 0 : theme.space['2'],
                  marginEnd: stacked ? 0 : theme.space['3'],
                  borderRadius: theme.radius.full,
                  backgroundColor: theme.colors.tealWash,
                }}
              >
                <AppIcon name="seats" size="sm" color="success" />
                <AppText role="chip" style={{ color: theme.colors.success }}>
                  {t('trip.seatsLeftShort', { count: seatsLeft })}
                </AppText>
              </View>
            )}
          </View>
          <AppIcon name="chevron.next" />
        </View>
      </TouchableRipple>
    </View>
  );
}

interface TimesProps {
  onPress: (() => void) | undefined;
  name: string;
  hint: string;
  ripple: string;
  children: ReactNode;
}

/** The first line: the button that opens the trip on a card, text read as one sentence in the sheet. */
function Times({ onPress, name, hint, ripple, children }: TimesProps) {
  const theme = useAppTheme();
  const pad = tokens.layout.cardPadding;
  if (onPress === undefined) {
    return (
      // The sheet's title or strip is above it, not a box edge, so less room on top (the M26 boards).
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={name}
        style={{ padding: pad, paddingTop: theme.space['2'] }}
      >
        {children}
      </View>
    );
  }
  return (
    <TouchableRipple
      onPress={onPress}
      rippleColor={ripple}
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityHint={hint}
      style={{ minHeight: theme.size.touchMin, minWidth: theme.size.touchMin, padding: pad }}
    >
      {children}
    </TouchableRipple>
  );
}
