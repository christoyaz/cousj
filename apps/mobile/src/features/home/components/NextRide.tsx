// Home's next ride (05 M11, S0-86; B30): the next occurrence within 7 days in an outlined box (16 dp radius,
// outlineVariant) on top of the Where to? card. Its title line names the day and the campus ("Today · To CST
// Mar Roukoz"). A seat: the TripCard with no seats chip (the seat is the member's), its driver row opening the
// person card. A trip driven: "Leaves" over the departure and, to a campus, "Arrives by" over the promise, then
// the passengers line. The whole box opens the trip (M26). From T−60 an "Open trip day" button (48 dp, tonal)
// in the same box opens M36 (B38); it is a button of its own, never inside the card's. On a booked seat the T−60
// status line sits above it: "Ride hasn't started yet" until the driver's own Start trip tap (driver_started_at),
// then "On the way · live" with the red dot. Home reads on focus, so the line changes at the next read.
// Offline, neither the line nor the button shows (S0-88).
// A seat whose driver the server hides draws nothing.
import type { HomeOccurrence } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useConnection } from '../../../lib/connection';
import { formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppIcon, AppText, Card, TripCard, useAnnounce } from '../../../ui';
import { tripDay } from '../../trip';
import { hiddenFromAccessibility } from '../../../ui/state';
import { opensTripDay, rideStatusLine } from '../trip-day-entry';

// The live red dot (07 §3.2.6: the one red that is not an error), as the trip day draws it.
const LIVE_DOT = 8;

// A zero-width space in the tripTime role, as TripCard's: it gives the small time the big one's line.
const STRUT = String.fromCharCode(0x200b);

export interface NextRideProps {
  next: HomeOccurrence;
  now: Date;
  /** A clock that keeps moving while Home stays open: gates Open trip day, which `now` (the read's) would miss. */
  clock: Date;
  onOpen: () => void;
  onDriver: () => void;
  onOpenDay: () => void;
  /** The driver's live time at my pickup (B38b): the range is drawn around it, not the planned one. */
  livePickupAt?: Date | undefined;
}

export function NextRide({
  next,
  now,
  clock,
  onOpen,
  onDriver,
  onOpenDay,
  livePickupAt,
}: NextRideProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  // Offline, the T−60 line and Open trip day wait for the connection (05 M11, S0-88).
  const { offline } = useConnection();
  const status = offline ? 'none' : rideStatusLine(next, clock);
  // Said only when the card with that line is drawn.
  const drawn = next.side !== 'riding' || next.driver !== null;
  const said = status === 'live' ? t('tripday.live') : t('tripday.pending');
  useAnnounce(drawn && status !== 'none' ? said : null);
  if (next.side === 'riding' && next.driver === null) return null;
  const departs = new Date(next.departsAt);
  const campus = next.campus.shortName;
  // A trip the member drives says so (the M11 driving board).
  const to = next.direction === 'to_campus';
  const titleOf = (date: string) => {
    if (next.side === 'riding') {
      return to ? t('trip.title.to', { date, campus }) : t('trip.title.from', { date, campus });
    }
    return to
      ? t('home.nextRide.driving.to', { date, campus })
      : t('home.nextRide.driving.from', { date, campus });
  };
  const title = titleOf(tripDay(t, departs, now));
  const titleSpoken = titleOf(tripDay(t, departs, now, true));
  const box = {
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
    borderRadius: theme.radius.md,
    overflow: 'hidden' as const,
    // With the card's own 8 dp, Where to? sits 12 dp under the ride (M11).
    marginBottom: theme.space['1'],
  };
  const grey = { color: theme.colors.onSurfaceVariant };
  const openDay =
    !offline && opensTripDay(next, clock) ? (
      <AppButton
        label={t('home.nextRide.openDay')}
        variant="secondary"
        onPress={onOpenDay}
        testID="home.nextRide.openDay"
      />
    ) : null;

  if (next.side === 'riding' && next.driver !== null) {
    const driver = {
      name: `${next.driver.firstName} ${next.driver.lastName}`,
      verified: next.driver.verified,
    };
    const card =
      next.direction === 'to_campus' && next.latestArrivalAt !== null
        ? {
            direction: 'to_campus' as const,
            pickupEtaAt: livePickupAt ?? new Date(next.pickupEtaAt ?? next.departsAt),
            ...(next.promisedPickupAt === null
              ? {}
              : { promisedPickupAt: new Date(next.promisedPickupAt) }),
            latestArrivalAt: new Date(next.latestArrivalAt),
          }
        : { direction: 'from_campus' as const, departsAt: departs };
    return (
      <View testID="home.nextRide" style={box}>
        <AppText
          role="cardTitle"
          accessibilityRole="header"
          accessibilityLabel={titleSpoken}
          style={{
            paddingHorizontal: tokens.layout.cardPadding,
            paddingTop: theme.space['3'],
            color: theme.colors.onSurface,
          }}
        >
          {title}
        </AppText>
        <TripCard
          {...card}
          campus={{ shortName: campus, code: next.campus.code }}
          driver={driver}
          seatsLeft={null}
          onPress={onOpen}
          onDriverPress={onDriver}
          embedded
          testID="home.nextRide.card"
        />
        {status === 'none' && openDay === null ? null : (
          <View
            style={{ padding: tokens.layout.cardPadding, paddingTop: 0, gap: theme.space['2'] }}
          >
            {status === 'pending' ? (
              <View
                accessible
                accessibilityLiveRegion="polite"
                testID="home.nextRide.status"
                style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}
              >
                <AppIcon name="time" size="sm" color="onSurfaceVariant" />
                <AppText role="secondary" style={[grey, { flexShrink: 1 }]}>
                  {t('tripday.pending')}
                </AppText>
              </View>
            ) : status === 'live' ? (
              <View
                accessible
                accessibilityLiveRegion="polite"
                testID="home.nextRide.status"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.space['2'],
                  minHeight: theme.size.touchMin,
                }}
              >
                <View
                  style={{
                    width: LIVE_DOT,
                    height: LIVE_DOT,
                    borderRadius: theme.radius.full,
                    backgroundColor: theme.colors.error,
                  }}
                />
                <AppText role="body">{t('tripday.live')}</AppText>
              </View>
            ) : null}
            {openDay}
          </View>
        )}
      </View>
    );
  }

  // A trip the member drives.
  const leaves = formatTime(departs);
  const arrives = next.latestArrivalAt === null ? null : formatTime(new Date(next.latestArrivalAt));
  const occupancy = t('trips.row.occupancy', {
    passengers: next.passengers ?? 0,
    seats: next.seatsLeft ?? 0,
  });
  const spoken = [
    titleSpoken,
    t('home.nextRide.leaves.a11y', { time: leaves }),
    arrives === null ? null : t('trip.arrivesBy.a11y', { time: arrives }),
    occupancy,
  ]
    .filter((part) => part !== null)
    .join(', ');
  const driven = (
    <Card onPress={onOpen} accessibilityLabel={spoken} testID="home.nextRide.trip">
      <View style={{ gap: theme.space['2'] }}>
        <AppText role="cardTitle" style={{ color: theme.colors.onSurface }}>
          {title}
        </AppText>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <View>
            <AppText role="caption" style={grey}>
              {t('home.nextRide.leaves')}
            </AppText>
            <AppText role="tripTime" style={{ color: theme.colors.primary }}>
              {leaves}
            </AppText>
          </View>
          {arrives === null ? null : (
            <View style={{ alignItems: 'flex-end' }}>
              <AppText role="caption" style={grey}>
                {t('trip.arrivesBy')}
              </AppText>
              {/* On the departure's baseline, as TripCard draws the promise: sectionTitle's look, not a header. */}
              <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                <AppText role="tripTime" {...hiddenFromAccessibility}>
                  {STRUT}
                </AppText>
                <AppText
                  role="sectionTitle"
                  accessibilityRole="text"
                  style={{ color: theme.colors.primary, fontVariant: ['tabular-nums'] }}
                >
                  {arrives}
                </AppText>
              </View>
            </View>
          )}
        </View>
        <View
          testID="home.nextRide.divider"
          style={{ height: 1, backgroundColor: theme.colors.outlineVariant }}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
          <View
            testID="home.nextRide.group-mark"
            style={{
              width: theme.size.avatarMd,
              height: theme.size.avatarMd,
              borderRadius: theme.radius.full,
              backgroundColor: theme.colors.secondaryContainer,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AppIcon name="passengers" size="sm" color="onSecondaryContainer" />
          </View>
          <AppText role="secondary" style={{ flex: 1, color: theme.colors.onSurface }}>
            {t('home.nextRide.occupancy', {
              passengers: next.passengers ?? 0,
              seats: next.seatsLeft ?? 0,
            })}
          </AppText>
          <AppIcon name="chevron.next" />
        </View>
      </View>
    </Card>
  );
  return (
    <View testID="home.nextRide" style={box}>
      {driven}
      {openDay === null ? null : (
        <View style={{ padding: tokens.layout.cardPadding, paddingTop: 0 }}>{openDay}</View>
      )}
    </View>
  );
}
