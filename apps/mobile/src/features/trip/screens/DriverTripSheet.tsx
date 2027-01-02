// M26's sheet for the trip's driver (05 M26, S0-67, S0-110; B28 part 4): the title (the day and the campus, as
// the passenger's sheet has it), a strip for a cancelled or completed trip, the driver's time line ("Leaves
// 07:30 · at CST by 08:10", read as one sentence; from a campus "Leaves CST 17:30"), the passengers' header
// with the seats left ("Passengers · 1 seat left", "Passengers · Full"), and the requests waiting as a row
// that opens the Requests tab (05 M26: the driver's Requests). Fed by props; calls no server. The passengers'
// rows come with B33's bookings; the map, the three heights and the stop list with B14b. Find passengers (→ M28,
// B32) is the button under the sheet, as the board draws it, while the trip is scheduled and has a seat left (M28 sends any other
// trip back here; the matching-pin count of 05 M26 is not shown: the search is rate-limited, 08 §14.2). At the foot (S0-110, T1; B36 part 4c): Edit trip (→ M30) while the trip is scheduled, and Cancel
// trip (red, last; → M31) while it is scheduled or boarding, as get_cancel_terms allows; each only when the
// screen gives its action. Under the header, each confirmed passenger has a red "Remove {{name}}" row while the trip is
// scheduled or boarding (B36, 03 §4.2 remove_passenger: 05 draws no such row, decisions log); it hands the booking
// and the full name to `onRemovePassenger`.
// Each rider of a seat is a PersonRow under the passengers' header (S0-110: the full name, the Verified mark only when true,
// a button to the person card M35 through `onOpenRider`, plain text without it); the Remove row sits under its rider.
// Under it, the pickup ("Pickup 07:41 · Stop one"; from a campus the drop-off, "Drop-off 17:52 · Stop two") when the trip
// still has that stop with a planned time. The rows scroll when a full car, a request and the foot rows outgrow the
// screen (05 §1.2: landscape stays usable).
import type { ReactNode } from 'react';
import type { DriverTrip } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import {
  AppButton,
  AppIcon,
  AppText,
  ListRow,
  PersonRow,
  SectionHeader,
  StatusStrip,
  photoOf,
} from '../../../ui';
import { tripDay } from '../trip-day';

export interface DriverTripSheetProps {
  trip: DriverTrip;
  /** The caller's clock, for "Today" and "Tomorrow". */
  now: Date;
  /** Opens the requests waiting (the Requests tab). */
  onRequests: () => void;
  /** Opens M36, the trip day; given from T-60 while the trip is live (05 M26 Actions). */
  onTripDay?: () => void;
  /** Opens M28, Find passengers. */
  onFindPassengers?: () => void;
  /** Opens M30, Edit trip. */
  onEdit?: () => void;
  /** Opens M31, the driver's Cancel trip sheet. */
  onCancel?: () => void;
  /** The route's word about the page itself (05 §4.1 S-ERR), in the sheet's head. */
  notice?: ReactNode;
  /** Opens the person card (M35) of one rider; without it the rider's name is plain text. */
  onOpenRider?: (userId: string) => void;
  /** Opens M31's sheet for one passenger. */
  onRemovePassenger?: (seat: { bookingId: string; name: string }) => void;
}

const EDITABLE: ReadonlySet<DriverTrip['status']> = new Set(['scheduled']);
const CANCELLABLE: ReadonlySet<DriverTrip['status']> = new Set(['scheduled', 'boarding']);

export function DriverTripSheet({
  trip,
  now,
  onRequests,
  onTripDay,
  onFindPassengers,
  onEdit,
  onCancel,
  notice,
  onOpenRider,
  onRemovePassenger,
}: DriverTripSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const departure = new Date(trip.departureAt);
  const campus = trip.campus.shortName;
  const campusCode = trip.campus.code;
  const titleOf = (date: string) =>
    trip.direction === 'to_campus'
      ? t('trip.title.to', { date, campus })
      : t('trip.title.from', { date, campus });
  const time = formatTime(departure);
  const line =
    trip.direction === 'to_campus' && trip.latestArrivalAt !== null
      ? {
          text: t('trip.driver.line.to', {
            time,
            campusCode,
            promise: formatTime(new Date(trip.latestArrivalAt)),
          }),
          spoken: t('trip.driver.line.to.a11y', {
            time,
            campusCode,
            promise: formatTime(new Date(trip.latestArrivalAt)),
          }),
        }
      : {
          text: t('trip.leavesCampus', { campusCode, time }),
          spoken: t('trip.leavesCampus.a11y', { campus: campusCode, time }),
        };
  const state =
    trip.status === 'cancelled'
      ? t('trip.state.cancelled')
      : trip.status === 'completed'
        ? t('trip.state.completed')
        : null;
  // M26's driver board: each foot row is led by its icon on a round tint and closed by a hairline.
  const mark = (icon: 'edit' | 'cancel' | 'navigate' | 'inbox', danger = false) => (
    <View
      style={{
        width: theme.space['8'],
        height: theme.space['8'],
        borderRadius: theme.radius.full,
        backgroundColor: danger ? theme.colors.errorContainer : theme.colors.surfaceVariant,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppIcon name={icon} color={danger ? 'error' : 'onSurface'} />
    </View>
  );
  const find =
    onFindPassengers !== undefined && trip.status === 'scheduled' && trip.seatsLeft > 0
      ? onFindPassengers
      : undefined;
  const sheet = (
    <ScrollView
      testID="trip.driver.sheet"
      style={{ backgroundColor: theme.colors.surface, flexGrow: 0, flexShrink: 1 }}
    >
      <View
        style={{
          paddingHorizontal: tokens.layout.gutter,
          paddingTop: theme.space['2'],
          gap: theme.space['3'],
        }}
      >
        <AppText
          role="cardTitle"
          accessibilityRole="header"
          accessibilityLabel={titleOf(tripDay(t, departure, now, true))}
        >
          {titleOf(tripDay(t, departure, now))}
        </AppText>
        {notice}
        {state === null ? null : <StatusStrip kind="neutral" icon="time" text={state} />}
        <AppText role="body" accessibilityLabel={line.spoken}>
          {line.text}
        </AppText>
      </View>
      <SectionHeader
        title={
          trip.seatsLeft === 0
            ? t('trip.driver.passengers.full')
            : t('trip.driver.passengers', { count: trip.seatsLeft })
        }
        testID="trip.driver.passengers"
      />
      {trip.seats.map((seat) => {
        // Every seat the read model gives (it holds no cancelled booking) with the rider it names.
        if (seat.rider === null || seat.rider === undefined) return null;
        const rider = seat.rider;
        const name = `${rider.firstName} ${rider.lastName}`;
        // The rider's stop and its planned time: the pickup, or from a campus the drop-off (everyone boards at the campus, so the
        // server stores a seat's stop on its drop-off there); a removed stop, or none yet, says nothing.
        const stop = trip.stops.find((s) => s.seq === seat.pickupSeq);
        // The number the map draws on that stop (driverTripMap): a removed stop takes none and shifts none.
        const number =
          stop === undefined
            ? null
            : trip.stops.filter((s) => s.kind === 'pickup' || s.kind === 'dropoff').indexOf(stop) +
              1;
        const when =
          stop === undefined || stop.etaAt === null ? null : formatTime(new Date(stop.etaAt));
        let pickup: string | null = null;
        if (stop !== undefined && when !== null) {
          pickup =
            stop.kind === 'dropoff'
              ? t('trip.driver.rider.dropoff', { time: when, stop: stop.label })
              : t('trip.driver.rider.pickup', { time: when, stop: stop.label });
        }
        return (
          <View
            key={seat.bookingId}
            style={{
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: theme.colors.outlineVariant,
            }}
          >
            <PersonRow
              leading={
                number === null ? undefined : (
                  // The passenger's number on the route, as the board's ring draws it.
                  <View
                    testID={`trip.driver.rider.${seat.bookingId}-number`}
                    style={{
                      minWidth: theme.space['6'],
                      minHeight: theme.space['6'],
                      borderRadius: theme.radius.full,
                      borderWidth: 2,
                      borderColor: theme.colors.primary,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <AppText role="secondary" style={{ color: theme.colors.primary }}>
                      {String(number)}
                    </AppText>
                  </View>
                )
              }
              name={name}
              photo={photoOf(seat.rider)}
              verified={rider.verified}
              onPress={onOpenRider === undefined ? undefined : () => onOpenRider(rider.id)}
              testID={`trip.driver.rider.${seat.bookingId}`}
            />
            {pickup === null ? null : (
              <AppText
                role="secondary"
                style={{
                  color: theme.colors.onSurfaceVariant,
                  // Under the name, not under the number.
                  paddingStart: theme.space['4'] + theme.space['6'] + theme.space['3'],
                  paddingEnd: tokens.layout.gutter,
                  paddingBottom: theme.space['2'],
                }}
              >
                {pickup}
              </AppText>
            )}
            {onRemovePassenger !== undefined &&
            seat.status === 'confirmed' &&
            CANCELLABLE.has(trip.status) ? (
              <ListRow
                title={t('trip.driver.seat.remove', { name })}
                destructive
                onPress={() => onRemovePassenger({ bookingId: seat.bookingId, name })}
                testID={`trip.driver.seat.${seat.bookingId}`}
              />
            ) : null}
          </View>
        );
      })}
      {trip.pendingRequestsCount > 0 ? (
        <ListRow
          title={t('trip.driver.requests', { count: trip.pendingRequestsCount })}
          onPress={onRequests}
          leading={mark('inbox')}
          divider
          testID="trip.driver.requests"
        />
      ) : null}
      {onTripDay === undefined ? null : (
        <ListRow
          title={t('trip.actions.tripDay')}
          onPress={onTripDay}
          leading={mark('navigate')}
          divider
          testID="trip.driver.day"
        />
      )}
      {onEdit !== undefined && EDITABLE.has(trip.status) ? (
        <ListRow
          title={t('trip.driver.edit')}
          onPress={onEdit}
          leading={mark('edit')}
          divider
          testID="trip.driver.edit"
        />
      ) : null}
      {onCancel !== undefined && CANCELLABLE.has(trip.status) ? (
        <ListRow
          title={t('trip.driver.cancel')}
          destructive
          onPress={onCancel}
          leading={mark('cancel', true)}
          divider
          testID="trip.driver.cancel"
        />
      ) : null}
    </ScrollView>
  );
  if (find === undefined) return sheet;
  return (
    <View style={{ flexShrink: 1 }}>
      {sheet}
      {/* The board's bottom button: it stays under the sheet while the rows scroll. */}
      <View
        style={{
          paddingHorizontal: tokens.layout.gutter,
          paddingVertical: theme.space['3'],
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.colors.outlineVariant,
          backgroundColor: theme.colors.surface,
        }}
      >
        <AppButton
          size="lg"
          icon="action.findPassengers"
          label={t('trip.driver.findPassengers')}
          onPress={find}
          testID="trip.driver.find"
        />
      </View>
    </View>
  );
}
