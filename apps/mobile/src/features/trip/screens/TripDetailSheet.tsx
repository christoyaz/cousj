// M26's sheet for a passenger before a seat is booked (05 M26, §4.9; S0-66, S0-67, S0-95, S0-110; B31): the
// title line (the day and the campus, "Mon 12 Oct · To CST Mar Roukoz"), then, once a request is sent, the
// strip "Request pending" with no time (booked: "You're booked", B38; once the driver changed the trip and the
// passenger has not reviewed it, "Departure moved: 07:25 → 07:35" over "Keep your seat or cancel for free" with Review, B36), then the trip card's first line and its driver row (the card's
// sheet form), and the ActionBar with the viewer's one action: "Request a seat" for a prospect (it opens
// M27), "Withdraw request", outlined as drawn, for a requester. It takes typed props and calls no server.
// It is the three-height sheet of §4.9 (S0-66): the peek holds the title, the state strip and the trip card with its
// driver row; the stop list is the half and full content; the action is pinned in the bar under it at every height.
// The page draws the map behind it and hears the height the sheet rests at.
import type { ReactNode } from 'react';
import type { PassengerTrip } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useConnection } from '../../../lib/connection';
import { useAppTheme } from '../../../theme/theme';
import { formatTime } from '../../../lib/time';
import {
  ActionBar,
  AppIcon,
  AppText,
  ListRow,
  RowDisc,
  StatusStrip,
  StopList,
  TripCard,
  type TripCardProps,
} from '../../../ui';
import { AppBottomSheet } from '../../../ui/AppBottomSheet';
import { tripDay } from '../trip-day';
import { OfflineNotice, OfflineReason } from '../../connection';
import type { ProspectStops } from '../prospect-stops';

type SeatStatus = PassengerTrip['myBooking']['status'];

type WithoutHandlers<T> = T extends unknown
  ? Omit<T, 'onPress' | 'onDriverPress' | 'testID'>
  : never;

export type TripDetailViewer =
  | { role: 'prospect'; onRequest: () => void }
  | { role: 'requested'; onWithdraw: () => void; withdrawing?: boolean }
  /**
   * A booked passenger (B38): the seat's state. A confirmed seat can be cancelled (M31, B36) when the page gives
   * `onCancel`; a boarded or finished seat has no action here (the trip-day screen, M36, brings its own).
   */
  | {
      role: 'booked';
      status: SeatStatus;
      onCancel?: () => void;
      /** Opens M36, the trip day; given from T-60 while the seat is live (05 M26 Actions). */
      onTripDay?: () => void;
      /** Opens the chat with the driver: the bar's action (S0-110). Null while the chat is being found. */
      onMessage?: (() => void) | null;
      /**
       * The driver's change the passenger has not reviewed (05 M26 strip, S0-67; M32): the departure's old and new
       * times when it moved (null when only something else changed), and the strip's Review, which the page opens M32
       * with. The strip takes the place of "You're booked".
       */
      change?: { moved: { old: Date; new: Date } | null; onReview: () => void };
    };

/** The title line's height until it is measured: the card title's 22 dp line. */
const TITLE_HEIGHT = 22;
/** An action's row with its line. */
const ROW_HEIGHT = tokens.layout.listRowOneLine + 1;

export interface TripDetailSheetProps {
  /** The trip as the card shows it, with its departure for the title's day. */
  trip: WithoutHandlers<TripCardProps> & { departureAt: Date };
  viewer: TripDetailViewer;
  /** The caller's clock, for "Today" and "Tomorrow". */
  now: Date;
  /** Opens the person card (M35). */
  onDriverPress: () => void;
  /**
   * The route as text for a viewer without a seat (05 P3, S0-95): the departure, the other riders as approximate
   * areas and the campus. Left out for a booked passenger, who is given the riders' names elsewhere.
   */
  stops?: ProspectStops;
  /** The height the sheet rests at, in dp, each time it changes: the page gives it to the map (§4.9). */
  onSheetHeight?: (height: number) => void;
  /** The route's word about the page itself (05 §4.1 S-ERR), in the sheet's head. */
  notice?: ReactNode;
  /** The trip's car line, under the driver row (05 M26; X1). */
  car?: ReactNode;
}

export function TripDetailSheet({
  trip,
  viewer,
  now,
  onDriverPress,
  stops,
  onSheetHeight,
  notice,
  car,
}: TripDetailSheetProps) {
  const theme = useAppTheme();
  const { bottom } = useSafeAreaInsets();
  const { t } = useTranslation();
  const { offline } = useConnection();
  const campus = trip.campus.shortName;
  const titleOf = (date: string) =>
    trip.direction === 'to_campus'
      ? t('trip.title.to', { date, campus })
      : t('trip.title.from', { date, campus });
  const primary =
    viewer.role === 'prospect'
      ? { label: t('trip.actions.requestSeat'), onPress: viewer.onRequest, icon: 'seats' as const }
      : viewer.role === 'requested'
        ? {
            label: t('trip.actions.withdrawRequest'),
            onPress: viewer.onWithdraw,
            loading: viewer.withdrawing ?? false,
            disabled: offline,
            variant: 'tertiary' as const,
          }
        : viewer.role === 'booked' && viewer.onMessage !== undefined
          ? {
              label: t('tripday.message', { name: trip.driver.name }),
              icon: 'tab.chats' as const,
              onPress: viewer.onMessage ?? (() => undefined),
              disabled: viewer.onMessage === null,
            }
          : null;
  // S0-110: Cancel my seat is a red row at the foot of the sheet, a confirmed seat only.
  const cancel =
    viewer.role === 'booked' && viewer.status === 'confirmed' ? viewer.onCancel : undefined;
  const change = viewer.role === 'booked' ? viewer.change : undefined;
  const onTripDay = viewer.role === 'booked' ? viewer.onTripDay : undefined;
  // Nothing for a no-show or a dispute, whose words come with B39.
  const bookedStrip =
    viewer.role !== 'booked' || change !== undefined
      ? undefined
      : viewer.status === 'confirmed'
        ? t('trip.state.booked')
        : viewer.status === 'boarded'
          ? t('trip.state.onBoard')
          : viewer.status === 'completed'
            ? t('trip.state.completed')
            : undefined;
  // The boards draw the day and the campus at the peek height only before a seat is booked (issue 1418 list C), and
  // at every height for a booked passenger (S0-110; M26's booked half board, list I).
  const lead = (
    <View style={{ paddingHorizontal: tokens.layout.gutter }}>
      <AppText
        role="cardTitle"
        accessibilityRole="header"
        accessibilityLabel={titleOf(tripDay(t, trip.departureAt, now, true))}
      >
        {titleOf(tripDay(t, trip.departureAt, now))}
      </AppText>
    </View>
  );
  const booked = viewer.role === 'booked';
  const rows = (onTripDay === undefined ? 0 : 1) + (cancel === undefined ? 0 : 1);
  const underTitle =
    notice !== undefined ||
    offline ||
    viewer.role === 'requested' ||
    bookedStrip !== undefined ||
    change !== undefined;
  const peek = (
    <View>
      {booked ? lead : null}
      <View
        style={{
          paddingHorizontal: tokens.layout.gutter,
          paddingTop: underTitle ? theme.space['3'] : 0,
          gap: theme.space['3'],
        }}
      >
        {notice}
        <OfflineNotice loaded />
        {viewer.role === 'requested' ? <OfflineReason /> : null}
        {viewer.role === 'requested' ? (
          <StatusStrip kind="info" icon="time" text={t('trip.state.requestPending')} />
        ) : null}
        {bookedStrip === undefined ? null : (
          <StatusStrip kind="info" icon="accept" text={bookedStrip} />
        )}
        {change === undefined ? null : (
          <StatusStrip
            kind="info"
            text={
              change.moved === null
                ? t('trip.state.tripChanged')
                : t('trip.state.departureMoved', {
                    old: formatTime(change.moved.old),
                    new: formatTime(change.moved.new),
                  })
            }
            detail={t('trip.state.changeDetail')}
            onPress={change.onReview}
            action="review"
            testID="trip.change"
          />
        )}
      </View>
      <TripCard {...trip} onDriverPress={onDriverPress} testID="trip.card" />
      {car}
    </View>
  );
  return (
    <AppBottomSheet
      testID="trip.sheet"
      name={t('sheet.name.trip.a11y')}
      peekLead={booked ? undefined : { node: lead, height: TITLE_HEIGHT }}
      halfRoom={rows * ROW_HEIGHT}
      peek={peek}
      onIndexChange={(_index, height) => onSheetHeight?.(height)}
      bar={
        primary === null ? (
          // No action for this seat: the sheet still sits above the bottom inset, as over a bar.
          <View testID="trip.sheet-bar-inset" style={{ height: bottom + theme.space['4'] }} />
        ) : (
          <ActionBar primary={primary} testID="trip.action" />
        )
      }
    >
      {stops === undefined ? null : (
        <View
          testID="trip.stops"
          style={{ paddingHorizontal: tokens.layout.gutter, paddingVertical: theme.space['3'] }}
        >
          <StopList stops={stops.entries} promise={stops.promise} />
          {trip.seatsLeft === null ? null : (
            <View
              testID="trip.seats"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space['3'],
                marginTop: theme.space['3'],
                paddingTop: theme.space['3'],
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.outlineVariant,
              }}
            >
              <AppIcon name="seats" color="onSurfaceVariant" />
              <AppText role="body" style={{ flex: 1, color: theme.colors.onSurface }}>
                {t('trip.occupancy.summary', {
                  booked: t('trip.occupancy.booked', { count: stops.booked }),
                  seats: t('trip.occupancy.seatsLeft', { count: trip.seatsLeft }),
                })}
              </AppText>
            </View>
          )}
        </View>
      )}
      {onTripDay === undefined ? null : (
        <ListRow
          title={t('trip.actions.tripDay')}
          onPress={onTripDay}
          leading={<RowDisc icon="navigate" testID="trip.day-disc" />}
          divider="inset"
          testID="trip.day"
        />
      )}
      {cancel === undefined ? null : (
        <ListRow
          title={t('trip.actions.cancelSeat')}
          destructive
          onPress={cancel}
          leading={<RowDisc icon="cancel" danger testID="trip.cancelSeat-disc" />}
          divider="inset"
          testID="trip.cancelSeat"
        />
      )}
    </AppBottomSheet>
  );
}
