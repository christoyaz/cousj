// M12, the Trips list's content (05 M12; 07 §5.5 TripRow, §5.7; S0-69, S0-71, S0-106; B36): the chips All ·
// Driving · Riding, then "Upcoming" grouped by Beirut day (Today, Tomorrow, then "Mon 12 Oct"), then "Past",
// one TripRow per trip that opens it (M26), loading more as you scroll. A weekly trip or seat is its next
// day's row with "Every Monday". The rows come as the read model gives them, in its order, and the chips ask
// the caller for their filter (`list_my_trips`' role). It takes typed props and calls no server; the large
// title and the empty screen are the tab shell's (B25). A first load draws the chips, "Upcoming" and the
// Skeleton rows (the M12 loading boards). An empty Upcoming keeps the chips, with 07 §5.11's line and, when the
// caller gives them, Find a ride and Offer a ride under them; Past follows.
import type { MyTrip } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import { tokens } from '@cousj/design-tokens';
import type { TFunction } from 'i18next';
import { SectionList, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { calendarDaysBetween, formatTime, formatWeekday, pickupRange } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import {
  AppButton,
  AppText,
  DateChips,
  EmptyState,
  Skeleton,
  TripRow,
  type StatusVisual,
} from '../../../ui';
import { tripDay } from '../../trip';

export type TripsFilter = 'all' | 'driving' | 'riding';
/** The states this list draws (07 §5.7): a driven trip's, or the member's seat's (B36 part 4b). */
export type TripsStatus =
  | 'open'
  | 'boarding'
  | 'on_the_way'
  | 'arrived'
  | 'completed'
  | 'cancelled'
  | 'lapsed'
  | 'confirmed'
  | 'changed'
  | 'on_board'
  | 'absent'
  | 'driver_absent'
  | 'under_review'
  | 'you_cancelled'
  | 'cancelled_by_driver';

type CancelReason = NonNullable<Extract<MyTrip, { side: 'riding' }>['cancelReason']>;

interface TripsItemBase {
  id: string;
  departsAt: Date;
  campus: { shortName: string };
  status: TripsStatus;
  /** The occurrence belongs to a weekly trip or a weekly seat (S0-106). */
  weekly?: boolean;
}

export type TripsItem = TripsItemBase &
  (
    | ({
        side: 'riding';
        driver: { name: string; verified: boolean };
        /** Why the driver cancelled this seat (05 M12). */
        cancelReason?: CancelReason;
      } &
        // A seat to a campus has its pickup times while its stop is live; a cancelled one has none.
        (
          | { direction: 'to_campus'; pickupEtaAt?: Date; promisedPickupAt?: Date }
          | { direction: 'from_campus' }
        ))
    | {
        side: 'driving';
        direction: 'to_campus' | 'from_campus';
        passengers: number;
        seatsLeft: number;
      }
  );

export interface TripsListProps {
  filter: TripsFilter;
  onFilterChange: (filter: TripsFilter) => void;
  upcoming: TripsItem[];
  past: TripsItem[];
  /** The caller's clock, for "Today" and "Tomorrow". */
  now: Date;
  onOpenTrip: (id: string) => void;
  /** The empty Upcoming's actions. */
  onFindRide?: () => void;
  onOfferRide?: () => void;
  /** Asks for the next page. */
  onEndReached?: () => void;
  /** A first load with nothing cached: the chips, "Upcoming" and the Skeleton (05 §4.1 S-LOAD). */
  loading?: boolean;
  /** The rides still open to rating (05 M48); one Rate under its past trip each. */
  toRate?: readonly { tripId: string; bookingId: string; name: string }[];
  onRate?: (bookingId: string) => void;
  /** The locked cost share of a ride, as words, by trip id; none while cost sharing is off. */
  costs?: ReadonlyMap<string, string>;
}

const FILTERS: { filter: TripsFilter; key: string }[] = [
  { filter: 'all', key: tk('trips.filter.all') },
  { filter: 'driving', key: tk('trips.filter.driving') },
  { filter: 'riding', key: tk('trips.filter.riding') },
];

// 07 §5.7's rows for these states; "Changed · review" is 05 M12's (its look: B36 part 4b, decisions log).
const STATUS: Record<TripsStatus, Omit<StatusVisual, 'label'> & { key: string }> = {
  open: { ink: 'neutral', icon: 'seats', key: tk('trips.status.open') },
  boarding: { ink: 'primary', icon: 'time', key: tk('trips.status.boarding') },
  on_the_way: { ink: 'primary', icon: 'pin.driver', key: tk('trips.status.onTheWay') },
  arrived: { ink: 'success', icon: 'arrived', key: tk('trips.status.arrived') },
  completed: { ink: 'primary', icon: 'arrived', key: tk('trips.status.completed') },
  cancelled: { ink: 'neutral', icon: 'cancel', key: tk('trips.status.cancelled') },
  lapsed: { ink: 'neutral', icon: 'status.expired', key: tk('trips.status.lapsed') },
  confirmed: { ink: 'success', icon: 'status.ok', key: tk('trips.status.confirmed') },
  changed: { ink: 'warning', icon: 'edit', key: tk('trips.status.changed') },
  on_board: { ink: 'primary', icon: 'seats', key: tk('trips.status.onBoard') },
  absent: { ink: 'warning', icon: 'absent', key: tk('trips.status.absent') },
  driver_absent: { ink: 'warning', icon: 'absent', key: tk('trips.status.driverAbsent') },
  under_review: { ink: 'info', icon: 'status.info', key: tk('trips.status.underReview') },
  you_cancelled: { ink: 'neutral', icon: 'cancel', key: tk('trips.status.youCancelled') },
  cancelled_by_driver: { ink: 'error', icon: 'cancel', key: tk('trips.status.cancelledByDriver') },
};

// "Cancelled by driver: car problem" (05 M12: a cancelled row says why), one key a reason, never built in code.
const CANCELLED_BECAUSE: Record<CancelReason, string> = {
  car_problem: tk('trips.status.cancelledByDriverReason.car_problem'),
  illness: tk('trips.status.cancelledByDriverReason.illness'),
  emergency: tk('trips.status.cancelledByDriverReason.emergency'),
  schedule_change: tk('trips.status.cancelledByDriverReason.schedule_change'),
  holiday: tk('trips.status.cancelledByDriverReason.holiday'),
};

const INITIAL = 24;
/** The M12 loading boards draw four placeholder rows. */
const SKELETON_ROWS = 4;

interface DaySection {
  /** "Upcoming" or "Past" on the first day of its part. */
  part?: string;
  day: Date;
  data: TripsItem[];
}

/** Consecutive trips of one Beirut day make one section. */
function byDay(items: TripsItem[], part: string): DaySection[] {
  const sections: DaySection[] = [];
  for (const item of items) {
    const last = sections[sections.length - 1];
    if (last !== undefined && calendarDaysBetween(last.day, item.departsAt) === 0) {
      last.data.push(item);
    } else {
      sections.push({
        part: sections.length === 0 ? part : undefined,
        day: item.departsAt,
        data: [item],
      });
    }
  }
  return sections;
}

/** The row's time line, shown and spoken: a past completed trip "Left", else the plan. */
function timeLine(t: TFunction, item: TripsItem, past: boolean) {
  if (item.side === 'riding' && item.direction === 'to_campus' && item.pickupEtaAt !== undefined) {
    const range = pickupRange(item.pickupEtaAt, item.promisedPickupAt);
    const times = { from: formatTime(range.from), to: formatTime(range.to) };
    return { time: t('trips.row.pickup', times), timeSpoken: t('trip.pickupRange.a11y', times) };
  }
  const time = formatTime(item.departsAt);
  return past && item.status === 'completed'
    ? { time: t('trips.row.left', { time }) }
    : { time: t('trips.row.leaves', { time }) };
}

export function TripsList({
  filter,
  onFilterChange,
  upcoming,
  past,
  now,
  onOpenTrip,
  onFindRide,
  onOfferRide,
  onEndReached,
  loading = false,
  toRate = [],
  onRate,
  costs,
}: TripsListProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const coming = loading ? [] : byDay(upcoming, t('trips.section.upcoming'));
  const sections = loading ? [] : [...coming, ...byDay(past, t('trips.section.past'))];
  const pastFrom = coming.length;

  return (
    <SectionList
      sections={sections}
      keyExtractor={(item) => item.id}
      onEndReached={onEndReached}
      // A week of trips at most before "Past" (each day counts its header and footer too).
      initialNumToRender={INITIAL}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{
        paddingHorizontal: tokens.layout.gutter,
        paddingBottom: theme.space['4'],
      }}
      ListHeaderComponent={
        <View>
          {/* One radio group, each chip a radio, selected when chosen (B28's DateChips). */}
          {/* The strip takes no height for its touch slop, and here nothing is above or below to lend it. */}
          <View style={{ paddingVertical: theme.space['2'] }} testID="trips.filter-room">
            <DateChips
              options={FILTERS.map((chip) => ({ value: chip.filter, label: t(chip.key) }))}
              value={filter}
              onChange={(value) => {
                const chosen = FILTERS.find((chip) => chip.filter === value);
                if (chosen !== undefined && chosen.filter !== filter) onFilterChange(chosen.filter);
              }}
              testID="trips.filter"
            />
          </View>
          {loading ? (
            // The M12 loading boards: "Upcoming" over the placeholder rows.
            <View style={{ paddingTop: theme.space['4'], gap: theme.space['3'] }}>
              <AppText role="cardTitle" accessibilityRole="header">
                {t('trips.section.upcoming')}
              </AppText>
              <Skeleton screen={t('trips.title')} rows={SKELETON_ROWS} testID="trips.skeleton" />
            </View>
          ) : null}
          {!loading && upcoming.length === 0 ? (
            <View style={{ paddingVertical: theme.space['6'] }}>
              {onFindRide !== undefined && onOfferRide !== undefined ? (
                <EmptyState
                  icon="tab.trips"
                  text={t('trips.empty')}
                  testID="trips.emptyUpcoming"
                  primary={{ label: t('common.findRide'), onPress: onFindRide }}
                  secondary={{ label: t('common.offerRide'), onPress: onOfferRide }}
                />
              ) : (
                <EmptyState icon="tab.trips" text={t('trips.empty')} testID="trips.emptyUpcoming" />
              )}
            </View>
          ) : null}
        </View>
      }
      renderSectionHeader={({ section }) => (
        <View
          style={{
            paddingTop: theme.space['4'],
            paddingBottom: theme.space['2'],
            gap: theme.space['3'],
          }}
        >
          {section.part === undefined ? null : (
            <AppText role="cardTitle" accessibilityRole="header">
              {section.part}
            </AppText>
          )}
          <AppText
            role="sectionTitle"
            style={{ color: theme.colors.primary }}
            accessibilityLabel={tripDay(t, section.day, now, true)}
          >
            {tripDay(t, section.day, now)}
          </AppText>
        </View>
      )}
      renderItem={({ item, section }) => {
        const isPast = sections.indexOf(section) >= pastFrom;
        const status = STATUS[item.status];
        const reason =
          item.side === 'riding' && item.status === 'cancelled_by_driver'
            ? item.cancelReason
            : undefined;
        const common = {
          place:
            item.direction === 'to_campus'
              ? t('common.direction.to', { campus: item.campus.shortName })
              : t('common.direction.from', { campus: item.campus.shortName }),
          ...timeLine(t, item, isPast),
          repeat:
            item.weekly === true
              ? t('trips.row.repeat', { day: formatWeekday(item.departsAt, 'long') })
              : undefined,
          status: {
            ink: status.ink,
            icon: status.icon,
            label: t(reason === undefined ? status.key : CANCELLED_BECAUSE[reason]),
          },
          onPress: () => {
            onOpenTrip(item.id);
          },
          testID: `trips.row.${item.id}`,
        };
        return (
          <View style={{ marginBottom: theme.space['2'] }}>
            {item.side === 'riding' ? (
              <TripRow
                {...common}
                side="riding"
                person={item.driver.name}
                verified={item.driver.verified}
                cost={costs?.get(item.id)}
              />
            ) : (
              <TripRow
                {...common}
                side="driving"
                passengers={
                  isPast
                    ? t('trips.row.passengers', { count: item.passengers })
                    : t('trips.row.occupancy', {
                        passengers: item.passengers,
                        seats: item.seatsLeft,
                      })
                }
              />
            )}
            {isPast
              ? toRate
                  .filter((ride) => ride.tripId === item.id)
                  .map((ride) => (
                    <AppButton
                      key={ride.bookingId}
                      variant="text"
                      label={t('wrapup.rate', { name: ride.name })}
                      onPress={() => onRate?.(ride.bookingId)}
                      testID={`trips.rate.${ride.bookingId}`}
                    />
                  ))
              : null}
          </View>
        );
      }}
    />
  );
}
