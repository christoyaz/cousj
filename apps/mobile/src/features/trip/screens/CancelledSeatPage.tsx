// The page of a seat the driver cancelled (05 M26's state strip "Cancelled by the driver: car problem", M12's
// wording; DS-09; B36): who cancelled, which trip, and the reason when one is shown, from the member's own Trips
// row (useCancelledSeat, read by the trip page). The sentence says "your seat", which is true when the trip is
// cancelled and when the driver only took this passenger off a trip that still runs (remove_passenger).
import { tk } from '@cousj/i18n';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { EmptyState } from '../../../ui';
import type { CancelledSeat } from '../useCancelledSeat';

// "Cancelled by driver: car problem" is M12's row wording, one key a reason, never built in code.
const BECAUSE: Record<NonNullable<CancelledSeat['cancelReason']>, string> = {
  car_problem: tk('trips.status.cancelledByDriverReason.car_problem'),
  illness: tk('trips.status.cancelledByDriverReason.illness'),
  emergency: tk('trips.status.cancelledByDriverReason.emergency'),
  schedule_change: tk('trips.status.cancelledByDriverReason.schedule_change'),
  holiday: tk('trips.status.cancelledByDriverReason.holiday'),
};

export function CancelledSeatPage({ seat }: { seat: CancelledSeat }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const departs = new Date(seat.departsAt);
  const line = {
    driver: seat.driver === null ? '' : `${seat.driver.firstName} ${seat.driver.lastName}`,
    campus: seat.campus.shortName,
    date: formatDate(departs),
    time: formatTime(departs),
  };
  const status =
    seat.cancelReason === undefined
      ? t('trips.status.cancelledByDriver')
      : t(BECAUSE[seat.cancelReason]);
  const trip =
    seat.direction === 'to_campus'
      ? t('trip.cancelledSeat.to', line)
      : t('trip.cancelledSeat.from', line);
  // No flex: the trip page centres it, under its offline strip.
  return (
    <View style={{ backgroundColor: theme.colors.surface }}>
      <EmptyState
        icon="status.info"
        text={`${status}\n${trip}`}
        primary={{
          label: t('trip.cancelledSeat.back'),
          onPress: () => {
            router.replace('/trips');
          },
        }}
        testID="trip.cancelledSeat"
      />
    </View>
  );
}
