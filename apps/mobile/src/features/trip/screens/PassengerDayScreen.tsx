// M36 Trip day, the booked passenger's view (05 M36 "Shows" and "Passenger actions", §4.3 Ride status, §4.9; B38): a
// full-screen RouteMap under the three-height sheet and the ActionBar below it at every height (S0-66). The peek is
// the trip card's first line (Pickup and Arrives by over the range and the promise; "Leaves CST 17:30" from a
// campus), the driver row and the ride status line; after my pickup only "by 07:55" stays. Half holds my pickup,
// the buttons (I'm on board; Driver didn't come, greyed with its time until it opens) and the quick replies. The
// bar is I've arrived once it opens, else Message the driver. The instants are the server's (trip-day-passenger.ts);
// a refusal shows in the peek. Fed by props; calls no server. The live car (B38a: the marker on the map and the
// status line under "On the way · live") comes in as `car`, with the driver's arrival times: the pickup range moves
// with my stop's, and "Running late" shows once the campus time passes the promise (B38b, 04 §5.6.1).
import type { PassengerTrip } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { decodePolyline } from '../../../lib/polyline';
import { formatTime, pickupRange } from '../../../lib/time';
import { RouteMap, type LatLng } from '../../../map';
import type { CousjMapHandle } from '../../../map/CousjMap';
import { useFramePadding, usePageHeight } from '../../../map/frame-padding';
import { MapButtons } from '../../../map/MapButtons';
import { useAppTheme } from '../../../theme/theme';
import {
  ActionBar,
  AppButton,
  AppIcon,
  AppIconButton,
  AppText,
  PersonRow,
  QuickReplies,
  SectionHeader,
  StatusStrip,
  TripCard,
} from '../../../ui';
import { AppBottomSheet } from '../../../ui/AppBottomSheet';
import { quickReplyKey, quickReplySet } from '../../chat';
import { OfflineNotice } from '../../connection';
import type { LiveCarView } from '../../live/live-car';
import { myStop } from '../my-stop';
import { passengerDay } from '../trip-day-passenger';
import { useAnnounceChange } from '../useAnnounceChange';
import { useSayLine } from '../useSayLine';
import type { PassengerDayActions } from '../usePassengerDayActions';
import type { PickupCodeView } from '../usePickupCode';
import { LiveTrafficButton } from './LiveTrafficButton';
import { PickupCodeCard } from './PickupCodeCard';

/** What the screen reads: get_trip's passenger page (parsePassengerTrip), whole. */
export type PassengerDayPage = PassengerTrip;

export interface PassengerDayScreenProps {
  trip: PassengerDayPage;
  now: Date;
  actions: PassengerDayActions;
  /** My pickup code, read by usePickupCode (03 BK-5). */
  pickupCode: PickupCodeView;
  onBack: () => void;
  /** Opens the driver's person card (M35). */
  onDriver: (driverId: string) => void;
  /** Opens the trip's conversation (M42). */
  onMessage: (conversationId: string) => void;
  /** The driver's live car and its status line (B38a); left out, the line reads "On the way · live" and no car shows. */
  car?: LiveCarView | null;
  /** False while another screen covers this one: nothing is announced then. */
  focused?: boolean;
  /** The driver's car, in words, under the driver (05 M36 peek, X1). */
  vehicle?: ReactNode;
}

const TRIP_OVER: Record<string, string> = {
  arrived: tk('tripday.state.arrived'),
  completed: tk('trip.state.completed'),
  cancelled: tk('trip.state.cancelled'),
  lapsed: tk('trip.state.cancelled'),
};

/** The late time is read out again only when it moves by this much (05 M36 A11y). */
const ANNOUNCE_CHANGE_MS = 2 * 60_000;
const DOT = 8;

const latLng = (point: { lat: number; lng: number } | null | undefined): LatLng | undefined =>
  point === null || point === undefined ? undefined : { lat: point.lat, lng: point.lng };

export function PassengerDayScreen({
  trip,
  now,
  actions,
  pickupCode,
  onBack,
  onDriver,
  onMessage,
  car = null,
  focused = true,
  vehicle,
}: PassengerDayScreenProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const [sheetIndex, setSheetIndex] = useState<0 | 1 | 2>(0);
  const [sheetHeight, setSheetHeight] = useState(0);
  const map = useRef<CousjMapHandle>(null);
  const pageHeight = usePageHeight();
  const topCover = insets.top + tokens.space['2'] + tokens.size.touchMin;
  // Below the floating Back, above the sheet as measured.
  const padding = useFramePadding(topCover, sheetHeight, sheetIndex);
  const day = passengerDay(trip, now);
  const edge = tokens.layout.gutter;
  const route = useMemo(
    () => (trip.route === null || trip.route === undefined ? null : decodePolyline(trip.route)),
    [trip.route],
  );
  const carLat = car?.marker?.lat;
  const carLng = car?.marker?.lng;
  const carStale = car?.marker?.stale ?? false;
  const carAt = useMemo(
    () =>
      carLat === undefined || carLng === undefined
        ? undefined
        : { at: { lat: carLat, lng: carLng }, stale: carStale },
    [carLat, carLng, carStale],
  );
  const liveLine = car?.line ?? { kind: 'live' as const };
  const toCampus = trip.direction === 'to_campus';
  const campusAt = latLng(
    trip.stops.find((s) => s.kind === (toCampus ? 'destination' : 'origin'))?.point,
  );
  const { mine, mySeq } = myStop(trip);
  const myPoint = latLng(mine?.point);
  const departure = toCampus
    ? latLng(trip.stops.find((s) => s.kind === 'origin')?.point)
    : undefined;
  const driver = trip.driver;
  const name = driver === null ? '' : `${driver.firstName} ${driver.lastName}`;
  const over = TRIP_OVER[trip.status];
  const notice = actions.notice;
  const by = day.arrivesBy === null ? null : formatTime(day.arrivesBy);
  // the driver's live times, once they have started the trip (04 §5.6.1)
  const liveTimes = day.status === 'live' ? car?.eta : undefined;
  const liveStopAt = liveTimes?.stops.find((s) => s.seq === mySeq)?.at;
  // to a campus only: late once the live time, to the minute, passes the promise
  const liveCampusAt =
    liveTimes?.campusAt == null ? null : Math.round(liveTimes.campusAt / 60_000) * 60_000;
  const lateAt =
    (liveLine.kind === 'live' || liveLine.kind === 'stale') &&
    liveCampusAt !== null &&
    day.arrivesBy !== null &&
    liveCampusAt > day.arrivesBy.getTime()
      ? new Date(liveCampusAt)
      : null;
  // The time chips (07 §5.3, S0-34): "You · 07:41" on my own stop and the campus's time on the way there; no other
  // rider is named or placed. My stop reads the card's time (to the campus, the centre of its pickup range, gone once
  // I am on board) and is only placed when it is surely mine.
  const riding = ['confirmed', 'boarded'].includes(trip.myBooking.status) && day.bar !== 'over';
  const myEta = liveStopAt ?? (mine?.etaAt == null ? null : Date.parse(mine.etaAt));
  let myTime: string | null = null;
  if (mySeq !== undefined && riding) {
    if (!toCampus && myEta !== null) {
      myTime = formatTime(new Date(Math.round(myEta / 60_000) * 60_000));
    } else if (toCampus && day.pickup !== null) {
      const { from, to } = pickupRange(
        liveStopAt === undefined ? day.pickup.etaAt : new Date(liveStopAt),
        day.pickup.promisedAt,
      );
      myTime = formatTime(new Date((from.getTime() + to.getTime()) / 2));
    }
  }
  // every estimate on screen says where it comes from (05 M36): the range, my stop's time, the late line
  const etaSource =
    day.pickup === null && myTime === null && lateAt === null
      ? null
      : // the card falls back to the planned time when no live one is mine: that is no live traffic
        liveTimes?.traffic === true &&
          (liveStopAt !== undefined || (day.pickup === null && myTime === null))
        ? t('tripday.eta.traffic')
        : t('tripday.eta.estimate');
  const campusBy = day.bar === 'over' ? null : by;
  const code = trip.campus.code;
  const chips = [
    ...(myPoint !== undefined && myTime !== null
      ? [{ at: myPoint, text: t('map.chip.you', { time: myTime }) }]
      : []),
    ...(campusAt !== undefined && campusBy !== null
      ? [{ at: campusAt, text: t('map.chip.campusBy', { code, time: campusBy }) }]
      : []),
  ];
  // The late line is announced when it first shows and when it moves by 2 min or more from what was announced
  // (05 M36 A11y): a drift of a minute is not read out, and the changes add up until they reach 2 min.
  const lateMs = lateAt === null ? null : lateAt.getTime();
  const announce = useAnnounceChange(lateMs, ANNOUNCE_CHANGE_MS);
  const card = {
    campus: trip.campus,
    driver: { name, verified: driver?.verified ?? false },
    seatsLeft: null,
    onDriverPress: () => driver !== null && onDriver(driver.id),
    testID: 'tripday.card',
  };

  const bar =
    day.bar === 'over' ? (
      <ActionBar testID="tripday.action" primary={{ label: t('common.close'), onPress: onBack }} />
    ) : day.bar === 'arrived' ? (
      <ActionBar
        testID="tripday.action"
        primary={{ label: t('tripday.iArrived'), onPress: actions.arrived, loading: actions.busy }}
      />
    ) : (
      <ActionBar
        testID="tripday.action"
        primary={{
          label: t('tripday.message', { name }),
          onPress: () => actions.conversationId !== null && onMessage(actions.conversationId),
          disabled: actions.conversationId === null,
        }}
      />
    );

  // how old the last position is, once it is old (04 §5.7)
  const staleText =
    liveLine.kind !== 'stale'
      ? null
      : liveLine.elapsedMs < 60_000
        ? t('tripday.live.stale.seconds', { seconds: Math.floor(liveLine.elapsedMs / 1000) })
        : t('tripday.live.stale.minutes', { minutes: Math.floor(liveLine.elapsedMs / 60_000) });

  // the live status line's words
  const lineText =
    liveLine.kind === 'ended'
      ? t('tripday.live.ended')
      : liveLine.kind === 'endedLimit'
        ? t('tripday.live.endedTimeLimit')
        : liveLine.kind === 'notShared'
          ? t('tripday.live.notShared')
          : lateAt !== null
            ? t('tripday.live.late', { campus: trip.campus.code, time: formatTime(lateAt) })
            : (staleText ?? t('tripday.live'));
  // not while the line counts seconds up: a reader would say it again and again
  const sayLine = liveLine.kind !== 'stale' && announce;
  // iOS has no live region, so the line is announced there
  const sayNow = day.status === 'live' && liveLine.kind !== 'stale' && focused;
  useSayLine(sayNow ? lineText : null, lateMs, ANNOUNCE_CHANGE_MS);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      {campusAt === undefined ? null : (
        <RouteMap
          ref={map}
          route={route}
          {...(departure === undefined ? {} : { departure })}
          {...(myPoint === undefined ? {} : { myStop: myPoint })}
          {...(carAt === undefined ? {} : { car: carAt })}
          chips={chips}
          campus={{
            at: campusAt,
            code,
            ...(campusBy === null ? { shortName: trip.campus.shortName } : {}),
          }}
          padding={padding}
          attributionBottom={sheetHeight + theme.space['2']}
          testID="tripday.map"
        />
      )}
      {campusAt !== undefined ? (
        <MapButtons
          map={map}
          mapHeight={pageHeight}
          topCover={topCover}
          sheetHeight={sheetHeight}
        />
      ) : null}
      <View
        style={{
          position: 'absolute',
          top: insets.top + theme.space['2'],
          start: edge,
          borderRadius: theme.radius.full,
          backgroundColor: theme.colors.surface,
        }}
      >
        <AppIconButton
          icon="back"
          accessibilityLabel={t('common.back.a11y')}
          onPress={onBack}
          floating
        />
      </View>
      <AppBottomSheet
        name={t('sheet.name.tripDay.a11y')}
        testID="tripday.sheet"
        onIndexChange={(index, height) => {
          setSheetHeight(height);
          setSheetIndex(index);
        }}
        peek={
          <View style={{ paddingBottom: theme.space['3'], gap: theme.space['2'] }}>
            <OfflineNotice />
            <View style={{ paddingHorizontal: edge, gap: theme.space['2'] }}>
              {over === undefined ? null : (
                <StatusStrip kind="neutral" icon="time" text={t(over)} />
              )}
              {notice === null ? null : (
                <StatusStrip
                  kind="error"
                  text={
                    notice.kind === 'error'
                      ? t(notice.key, notice.params)
                      : t('errors.confirm_early_required')
                  }
                />
              )}
            </View>
            {day.pickup !== null && day.arrivesBy !== null ? (
              <TripCard
                {...card}
                direction="to_campus"
                pickupEtaAt={liveStopAt === undefined ? day.pickup.etaAt : new Date(liveStopAt)}
                {...(day.pickup.promisedAt === undefined
                  ? {}
                  : { promisedPickupAt: day.pickup.promisedAt })}
                latestArrivalAt={day.arrivesBy}
              />
            ) : day.leaves !== null ? (
              <TripCard {...card} direction="from_campus" departsAt={day.leaves} />
            ) : (
              <>
                {by === null ? null : (
                  <View style={{ paddingHorizontal: edge }}>
                    <AppText role="cardTitle">{t('tripday.by', { time: by })}</AppText>
                  </View>
                )}
                {driver === null ? null : (
                  <PersonRow
                    name={name}
                    verified={driver.verified}
                    onPress={() => onDriver(driver.id)}
                    testID="tripday.driver"
                  />
                )}
              </>
            )}
            {vehicle}
            <View style={{ paddingHorizontal: edge }}>
              {etaSource === null ? null : (
                <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
                  {etaSource}
                </AppText>
              )}
              {etaSource === t('tripday.eta.estimate') &&
              over === undefined &&
              campusAt !== undefined ? (
                <LiveTrafficButton campus={campusAt} />
              ) : null}
              {day.status === 'pending' ? (
                <StatusStrip kind="neutral" icon="time" text={t('tripday.pending')} />
              ) : day.status === 'live' ? (
                <View
                  accessible
                  accessibilityLiveRegion={sayLine ? 'polite' : 'none'}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.space['2'],
                    minHeight: theme.size.touchMin,
                  }}
                >
                  {lateAt !== null ? (
                    <AppIcon name="promise.risk" size="sm" color="warning" />
                  ) : liveLine.kind === 'ended' ||
                    liveLine.kind === 'endedLimit' ||
                    liveLine.kind === 'notShared' ? null : (
                    <View
                      style={{
                        width: DOT,
                        height: DOT,
                        borderRadius: theme.radius.full,
                        // the red live dot, grey once the last position is old (05 §4.3, 07 `map.stale`)
                        backgroundColor:
                          liveLine.kind === 'stale' ? theme.colors.outline : theme.colors.error,
                      }}
                    />
                  )}
                  <View style={{ flexShrink: 1 }}>
                    <AppText
                      role="body"
                      {...(lateAt === null ? {} : { style: { color: theme.colors.warning } })}
                    >
                      {lineText}
                    </AppText>
                    {lateAt === null || staleText === null ? null : (
                      <AppText role="caption">{staleText}</AppText>
                    )}
                  </View>
                </View>
              ) : null}
              {day.status === 'live' && carAt !== undefined ? (
                // the driver's position is on screen: what the passenger may do with it (08 L-10)
                <AppText role="caption">{t('live.passenger_notice')}</AppText>
              ) : null}
            </View>
            {pickupCode.kind === 'none' ? null : (
              <View style={{ paddingHorizontal: edge }}>
                <PickupCodeCard code={pickupCode} driver={name} />
              </View>
            )}
          </View>
        }
        bar={bar}
      >
        <View style={{ gap: theme.space['2'] }}>
          <View style={{ paddingHorizontal: edge, gap: theme.space['2'] }}>
            <SectionHeader
              title={t(toCampus ? tk('tripday.pickupAt') : tk('trip.request.dropoff.label'))}
            />
            <View accessible style={{ minHeight: theme.size.touchMin }}>
              <AppText role="body">{trip.myBooking.pickupLabel}</AppText>
            </View>
            {day.boarded === 'none' ? null : (
              <AppButton
                label={day.boarded === 'done' ? t('tripday.boarded.done') : t('tripday.boarded')}
                variant="secondary"
                disabled={day.boarded !== 'ready' || actions.busy}
                onPress={actions.boarded}
                testID="tripday.boarded"
              />
            )}
            {day.driverNoShow === 'none' ? null : (
              <AppButton
                label={
                  day.driverNoShow === 'done'
                    ? t('tripday.driverNoShow.done')
                    : day.driverNoShow === 'waiting' && day.driverNoShowOpensAt !== null
                      ? t('tripday.driverNoShow.at', { time: formatTime(day.driverNoShowOpensAt) })
                      : t('tripday.driverNoShow')
                }
                variant="tertiary"
                disabled={day.driverNoShow !== 'ready' || actions.busy}
                onPress={actions.driverNoShow}
                testID="tripday.driverNoShow"
              />
            )}
          </View>
          {day.quickReplies && actions.conversationId !== null ? (
            <QuickReplies
              testID="tripday.quick"
              replies={quickReplySet('passenger').map((code) => ({
                code,
                label: t(quickReplyKey(code, 'passenger')),
              }))}
              onSend={(code) => {
                const reply = quickReplySet('passenger').find((c) => c === code);
                if (reply !== undefined) actions.quickReply(reply);
              }}
              disabled={actions.busy}
            />
          ) : null}
        </View>
      </AppBottomSheet>
    </View>
  );
}
