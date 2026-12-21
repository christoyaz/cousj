// Home's next ride (05 M11, S0-86; B30): the next occurrence within 7 days in an outlined box (16 dp radius,
// outlineVariant) on top of the Where to? card. Its title line names the day and the campus ("Today · To CST
// Mar Roukoz"). A seat: the TripCard with no seats chip (the seat is the member's), its driver row opening the
// person card. A trip driven: "Leaves" over the departure and, to a campus, "Arrives by" over the promise, then
// the passengers line. The whole box opens the trip (M26). From T−60 an "Open trip day" button (48 dp, tonal)
// under the card opens M36 (B38); it is a button of its own, never inside the card's. Notes as built: the T−60
// status line ("Ride hasn't started yet", "On the way · live") waits for get_home to carry driver_started_at.
// A seat whose driver the server hides draws nothing.
import type { HomeOccurrence } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppIcon, AppText, Card, TripCard } from '../../../ui';
import { tripDay } from '../../trip';
import { opensTripDay } from '../trip-day-entry';

export interface NextRideProps {
  next: HomeOccurrence;
  now: Date;
  /** A clock that keeps moving while Home stays open: gates Open trip day, which `now` (the read's) would miss. */
  clock: Date;
  onOpen: () => void;
  onDriver: () => void;
  onOpenDay: () => void;
}

export function NextRide({ next, now, clock, onOpen, onDriver, onOpenDay }: NextRideProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  if (next.side === 'riding' && next.driver === null) return null;
  const departs = new Date(next.departsAt);
  const campus = next.campus.shortName;
  const titleOf = (date: string) =>
    next.direction === 'to_campus'
      ? t('trip.title.to', { date, campus })
      : t('trip.title.from', { date, campus });
  const title = titleOf(tripDay(t, departs, now));
  const titleSpoken = titleOf(tripDay(t, departs, now, true));
  const box = {
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
    borderRadius: theme.radius.md,
    overflow: 'hidden' as const,
  };
  const grey = { color: theme.colors.onSurfaceVariant };
  const openDay = opensTripDay(next, clock) ? (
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
            pickupEtaAt: new Date(next.pickupEtaAt ?? next.departsAt),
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
          testID="home.nextRide.card"
        />
        {openDay === null ? null : (
          <View style={{ padding: tokens.layout.cardPadding, paddingTop: 0 }}>{openDay}</View>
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
    <Card outlined onPress={onOpen} accessibilityLabel={spoken} testID="home.nextRide">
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
              <AppText role="tripTime" style={{ color: theme.colors.primary }}>
                {arrives}
              </AppText>
            </View>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
          <AppText role="secondary" style={[grey, { flex: 1 }]}>
            {occupancy}
          </AppText>
          <AppIcon name="chevron.next" />
        </View>
      </View>
    </Card>
  );
  if (openDay === null) return driven;
  return (
    <View testID="home.nextRide.group" style={{ gap: theme.space['2'] }}>
      {driven}
      {openDay}
    </View>
  );
}
