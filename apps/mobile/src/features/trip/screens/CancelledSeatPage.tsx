// The page of a seat the driver cancelled (05 M26's state strip "Cancelled by the driver: car problem", M12's
// wording; DS-09; B36): who cancelled, which trip, and the reason when one is shown. It reads the member's own
// Trips row (useCancelledSeat); anything else, a seat the member cancelled, a trip no row names or a read with
// no answer, shows `fallback` ("no longer available"). While the read is out nothing shows, so the fallback
// does not flash before the answer.
import { tk } from '@cousj/i18n';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { EmptyState } from '../../../ui';
import { useCancelledSeat, type CancelledSeat } from '../useCancelledSeat';

// "Cancelled by driver: car problem" is M12's row wording, one key a reason, never built in code.
const BECAUSE: Record<NonNullable<CancelledSeat['cancelReason']>, string> = {
  car_problem: tk('trips.status.cancelledByDriverReason.car_problem'),
  illness: tk('trips.status.cancelledByDriverReason.illness'),
  emergency: tk('trips.status.cancelledByDriverReason.emergency'),
  schedule_change: tk('trips.status.cancelledByDriverReason.schedule_change'),
  holiday: tk('trips.status.cancelledByDriverReason.holiday'),
};

export function CancelledSeatPage({
  tripId,
  fallback,
  now = new Date(),
}: {
  tripId: string;
  fallback: ReactNode;
  now?: Date;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const query = useCancelledSeat(tripId, now);
  if (query.status === 'loading') return <View style={{ flex: 1 }} />;
  if (query.status === 'none') return <>{fallback}</>;
  const { seat } = query;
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
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: theme.colors.surface }}>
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
