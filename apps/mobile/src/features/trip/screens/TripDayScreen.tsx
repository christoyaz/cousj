// M36 Trip day, the driver's view (05 M36 as amended by S0-113, §4.9; B38): a full-screen RouteMap under the
// three-height sheet and the ActionBar below it at every height (S0-66). The peek is the next stop only: "Next stop ·
// 07:46", its place, and two buttons: « I'm here » (open from the pickup − 15 min) and « Absent » (greyed as "Absent ·
// 07:51" until its time); On board is not a button. Half lists the other stops as plain rows, then the campus with its
// planned arrival and the promise. The bar is Start trip, then Navigate (→ M37) with Arrived beside it (all three on
// a trip the clock started before the driver's tap), then Close
// once the trip is over. The instants are the server's (trip-day-driver.ts); a refusal shows in the peek, the early
// Arrived as a strip that records it anyway. Fed by props; calls no server. The passenger's view is part 2.
import type { DriverTrip } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { decodePolyline } from '../../../lib/polyline';
import { formatTime } from '../../../lib/time';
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
  SectionHeader,
  StatusStrip,
} from '../../../ui';
import { AppBottomSheet } from '../../../ui/AppBottomSheet';
import { Divider } from '../../../ui/Divider';
import { hiddenFromAccessibility } from '../../../ui/state';
import { VerifiedBadge } from '../../../ui/VerifiedBadge';
import { OfflineNotice } from '../../connection';
import { driverDay, type DayStop } from '../trip-day-driver';
import { AbsentSheet } from './AbsentSheet';
import { CodeEntry } from './CodeEntry';
import { InterruptTripHost } from './InterruptTripHost';
import { LiveTrafficButton } from './LiveTrafficButton';
import type { InterruptReason } from '../interrupt-trip';
import { useContestWindow } from '../useContestWindow';
import type { TripDayActions } from '../useTripDayActions';

export interface TripDayScreenProps {
  trip: DriverTrip;
  now: Date;
  actions: TripDayActions;
  onBack: () => void;
  onNavigate: () => void;
  /** The trip was read as changed by the day itself (Interrupt trip): the route reads it again. */
  onChanged?: () => void;
  /** The server took an interruption, for this reason. */
  onInterrupted?: (reason: InterruptReason) => void;
  /** Drawn over the day, and hidden with it while a sheet asks: the Emergency button (X5). */
  overlay?: ReactNode;
}

const TRIP_OVER: Record<string, string> = {
  arrived: tk('tripday.state.arrived'),
  completed: tk('trip.state.completed'),
  cancelled: tk('trip.state.cancelled'),
  lapsed: tk('trip.state.cancelled'),
};

function pointOf(trip: DriverTrip, seq: number): LatLng | undefined {
  const point = trip.stops.find((s) => s.seq === seq)?.point;
  return point === null || point === undefined ? undefined : { lat: point.lat, lng: point.lng };
}

/** The longest one sharing session runs (04 §5.2). */
const SHARE_LIMIT_MS = 2 * 3_600_000;
const SHARE_AFTER_ARRIVAL_MS = 30 * 60_000;

/** Absent asks first (05 M39): the sheet is drawn beside the day, which is hidden from the screen reader while it is up. */
export function TripDayScreen(props: TripDayScreenProps) {
  // `open` is separate from the seat so the sheet keeps its words while it slides away (it stays mounted until then).
  const [absentFor, setAbsentFor] = useState<{ bookingId: string; name: string | null } | null>(
    null,
  );
  const [open, setOpen] = useState(false);
  // Interrupt trip asks first too (03 TR-7): its sheet is drawn beside the day, like Absent's.
  const [interrupting, setInterrupting] = useState(false);
  // The contest window the server applies, read once with the day so Absent's sheet has it when the driver taps.
  const contestMinutes = useContestWindow(true);
  const { actions } = props;
  return (
    <>
      <TripDayView
        {...props}
        onAbsent={(bookingId, name) => {
          setAbsentFor({ bookingId, name });
          setOpen(true);
        }}
        onInterrupt={() => setInterrupting(true)}
        asking={open || interrupting}
      />
      <InterruptTripHost
        tripId={props.trip.id}
        visible={interrupting}
        onClose={() => setInterrupting(false)}
        onDone={(reason) => {
          setInterrupting(false);
          props.onChanged?.();
          props.onInterrupted?.(reason);
        }}
      />
      <AbsentSheet
        visible={open}
        name={absentFor?.name ?? null}
        contestMinutes={contestMinutes}
        onConfirm={() => {
          // One tap sends: `open` is false at once, so a second tap while the sheet closes sends nothing.
          if (open && absentFor !== null) actions.absent(absentFor.bookingId);
          setOpen(false);
        }}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

/** A passenger's stop by its number, as the map draws it (S0-113); it grows with the text. */
function StopNumber({ n }: { n: number }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  return (
    <View
      accessible
      accessibilityLabel={t('tripday.row.noTime', { n })}
      style={{
        minWidth: theme.space['6'],
        minHeight: theme.space['6'],
        paddingHorizontal: theme.space['1'],
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: theme.radius.full,
        borderWidth: 2,
        borderColor: theme.colors.primary,
      }}
    >
      <AppText role="chip" style={{ color: theme.colors.primary }}>
        {String(n)}
      </AppText>
    </View>
  );
}

/** A later stop: the same numbered row as the next one, read as one sentence, under a line. */
function LaterStop({
  n,
  riders,
  place,
  line,
  spoken,
}: {
  n: number | null;
  riders: readonly { name: string; verified: boolean }[];
  /** The stop's label, the title when nobody is named. */
  place: string;
  /** The place and the time. */
  line: string;
  /** The number and the planned time, for a screen reader. */
  spoken: string;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const named = riders.map((r) => (r.verified ? `${r.name}, ${t('common.verified')}` : r.name));
  return (
    <>
      <Divider />
      <View
        accessible
        accessibilityLabel={[...named, place, spoken].filter((part) => part !== '').join(', ')}
        style={{
          minHeight: theme.size.touchMin,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['3'],
        }}
      >
        {/* The row's own words already say the stop's number. */}
        {n === null ? null : (
          <View {...hiddenFromAccessibility}>
            <StopNumber n={n} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          {riders.map((rider) => (
            <View
              key={rider.name}
              style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['1'] }}
            >
              <AppText role="cardTitle" style={{ flexShrink: 1 }}>
                {rider.name}
              </AppText>
              <VerifiedBadge verified={rider.verified} variant="inline" decorative />
            </View>
          ))}
          {riders.length === 0 ? <AppText role="cardTitle">{place}</AppText> : null}
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {riders.length === 0 ? spoken : line}
          </AppText>
        </View>
      </View>
    </>
  );
}

interface TripDayViewProps extends TripDayScreenProps {
  /** The driver tapped Absent for this seat: the sheet asks. */
  onAbsent: (bookingId: string, name: string | null) => void;
  /** The driver tapped Interrupt trip: the sheet asks. */
  onInterrupt: () => void;
  /** The sheet is up: the day behind it is not read out. */
  asking: boolean;
}

function TripDayView({
  trip,
  now,
  actions,
  onBack,
  onNavigate,
  onAbsent,
  onInterrupt,
  asking,
  overlay,
}: TripDayViewProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const [sheetIndex, setSheetIndex] = useState<0 | 1 | 2>(0);
  const [sheetHeight, setSheetHeight] = useState(0);
  const map = useRef<CousjMapHandle>(null);
  const pageHeight = usePageHeight();
  const topCover = insets.top + tokens.space['2'] + tokens.size.touchMin;
  // Below the floating Back, above the sheet.
  const padding = useFramePadding(topCover, sheetHeight, sheetIndex);
  // Seats the passenger boarded whose code the driver left with « Not now » (this screen only; the server keeps it open).
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  // A seat the passenger boarded whose code the server closed has nothing left for the driver either.
  const left = new Set([...skipped, ...actions.codeLocked]);
  const day = driverDay(trip, now, left);
  // A wrong-code or closed-code notice belongs to the passenger the peek was on: it goes when the peek moves on.
  const peekSeat = day.next?.bookingId ?? null;
  const clearCodeNotice = actions.clearCodeNotice;
  useEffect(() => {
    clearCodeNotice();
  }, [peekSeat, clearCodeNotice]);
  const edge = tokens.layout.gutter;
  const route = useMemo(
    () => (trip.route === null ? null : decodePolyline(trip.route)),
    [trip.route],
  );
  const campusAt = day.campus === null ? undefined : pointOf(trip, day.campus.seq);
  const origin = trip.stops.find((s) => s.kind === 'origin');
  const departure =
    origin !== undefined && trip.direction === 'to_campus' ? pointOf(trip, origin.seq) : undefined;
  // The passengers' stops are numbered on the map: pickups to a campus, drop-offs from it (04 §4.9).
  const stops = trip.stops
    .filter((s) => s.kind === 'pickup' || s.kind === 'dropoff')
    .flatMap((s, index) => {
      const at = pointOf(trip, s.seq);
      return at === undefined ? [] : [{ at, n: index + 1 }];
    });
  // The time chips (07 §5.3): each passenger stop's time with who it is for ("Maya K. · 07:44", S0-34), and "CST by
  // 07:55" at the campus on the way there. A seat's stop is its pickup, or from a campus its drop-off (pickupSeq).
  const chipText = (s: { seq: number }, time: string) => {
    const names = trip.seats
      .filter((seat) => seat.pickupSeq === s.seq)
      .filter((seat) => seat.status === 'confirmed' || seat.status === 'boarded')
      .flatMap((seat) =>
        seat.rider === null
          ? []
          : [`${seat.rider.firstName} ${Array.from(seat.rider.lastName)[0] ?? ''}.`],
      );
    return names.length === 0 ? time : t('map.chip.rider', { name: names.join(', '), time });
  };
  const chips = [
    ...trip.stops.flatMap((s) => {
      const at = pointOf(trip, s.seq);
      return (s.kind === 'pickup' || s.kind === 'dropoff') && at !== undefined && s.etaAt !== null
        ? [{ at, text: chipText(s, formatTime(new Date(s.etaAt))) }]
        : [];
    }),
    ...(campusAt !== undefined && trip.direction === 'to_campus' && trip.latestArrivalAt !== null
      ? [
          {
            at: campusAt,
            text: t('map.chip.campusBy', {
              code: trip.campus.code,
              time: formatTime(new Date(trip.latestArrivalAt)),
            }),
          },
        ]
      : []),
  ];
  const campus = trip.campus.shortName;
  const time = (stop: DayStop) => (stop.at === null ? null : formatTime(stop.at));
  const campusTime = day.campus === null ? null : time(day.campus);
  const campusLine =
    campusTime === null
      ? campus
      : trip.direction === 'to_campus' && trip.latestArrivalAt !== null
        ? t('tripday.campus.to', {
            campus,
            time: campusTime,
            promise: formatTime(new Date(trip.latestArrivalAt)),
          })
        : trip.direction === 'to_campus'
          ? t('tripday.campus.to.noPromise', { campus, time: campusTime })
          : t('tripday.campus.from', { campus, time: campusTime });
  // Who is picked up (or dropped) at a stop, by full name with the mark: the seats still in the car or to come.
  const ridersAt = (seq: number) =>
    trip.seats.flatMap((seat) =>
      seat.pickupSeq === seq &&
      (seat.status === 'confirmed' || seat.status === 'boarded') &&
      seat.rider !== null
        ? [
            {
              name: `${seat.rider.firstName} ${seat.rider.lastName}`,
              verified: seat.rider.verified,
            },
          ]
        : [],
    );
  const rowLine = (stop: DayStop) => {
    const at = time(stop);
    if (stop.n === null) return at === null ? '' : t('tripday.row.dropoff', { time: at });
    return at === null
      ? t('tripday.row.noTime', { n: stop.n })
      : t('tripday.row', { n: stop.n, time: at });
  };
  // A session lasts 2 h at most and never past the arrival + 30 min (04 §5.2): no window is invited after either.
  // The 2 h count from the driver's own tap: on a trip the clock started, a session cannot begin before it.
  const sharingFrom = trip.driverStartedAt ?? trip.startedAt;
  const arrivalAt = trip.latestArrivalAt ?? trip.plannedArrivalAt;
  const withinShareLimit =
    (sharingFrom === null || now.getTime() < Date.parse(sharingFrom) + SHARE_LIMIT_MS) &&
    (arrivalAt === null || now.getTime() < Date.parse(arrivalAt) + SHARE_AFTER_ARRIVAL_MS);
  const over = TRIP_OVER[trip.status];
  const next = day.next;
  const notice = actions.notice;

  const arrivedAction = {
    label: t('tripday.arrived'),
    onPress: () => actions.arrived(),
    disabled: !day.arrived || actions.busy,
  };
  const bar =
    day.bar === 'start_running' ? (
      // The clock started the trip: the driver's tap is still what shares the position (TR-3, 04 §5.1).
      <ActionBar
        testID="tripday.action"
        primary={{ label: t('tripday.start'), onPress: actions.start, loading: actions.busy }}
        start={{ label: t('tripday.navigate'), icon: 'navigate', onPress: onNavigate }}
        text={arrivedAction}
      />
    ) : day.bar === 'over' ? (
      <ActionBar testID="tripday.action" primary={{ label: t('common.close'), onPress: onBack }} />
    ) : day.bar === 'navigate' ? (
      <ActionBar
        testID="tripday.action"
        primary={{ label: t('tripday.navigate'), icon: 'navigate', onPress: onNavigate }}
        text={arrivedAction}
      />
    ) : (
      <ActionBar
        testID="tripday.action"
        primary={{
          label: t('tripday.start'),
          onPress: actions.start,
          disabled: day.bar === 'start_blocked',
          loading: actions.busy,
        }}
      />
    );

  return (
    <View
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
      {...(asking ? hiddenFromAccessibility : {})}
    >
      {day.campus !== null && campusAt !== undefined ? (
        <RouteMap
          ref={map}
          route={route}
          {...(departure === undefined ? {} : { departure })}
          stops={stops}
          chips={chips}
          campus={{ at: campusAt, code: trip.campus.code }}
          padding={padding}
          attributionBottom={sheetHeight + theme.space['2']}
          testID="tripday.map"
        />
      ) : null}
      {day.campus !== null && campusAt !== undefined ? (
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
          <View
            style={{
              paddingHorizontal: edge,
              paddingBottom: theme.space['3'],
              gap: theme.space['2'],
            }}
          >
            <OfflineNotice />
            {over !== undefined ? <StatusStrip kind="neutral" icon="time" text={t(over)} /> : null}
            {notice === null ? null : notice.kind === 'early' ? (
              <StatusStrip
                kind="warning"
                text={t('errors.confirm_early_required')}
                onPress={() => actions.arrived(true)}
                busy={actions.busy}
              />
            ) : (
              <StatusStrip kind="error" text={t(notice.key, notice.params)} />
            )}
            {day.bar === 'navigate' && day.shareable && actions.canResume && withinShareLimit ? (
              // The app was closed in a started trip, or sharing stopped: only the driver's tap shares again (04 §5.1)
              <StatusStrip
                kind="warning"
                icon="mapOff"
                text={t('live.resume.text')}
                detail={t('live.resume.detail')}
                onPress={actions.resume}
                testID="tripday.share"
              />
            ) : null}
            {day.bar === 'start_blocked' ? (
              <AppText role="secondary">{t('tripday.noSeat')}</AppText>
            ) : null}
            {next === null ? (
              over === undefined ? (
                <AppText role="body">{t('tripday.noNext')}</AppText>
              ) : null
            ) : (
              <>
                <View
                  accessible
                  accessibilityLabel={t('tripday.next.a11y', { time: time(next.stop) ?? '' })}
                >
                  <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
                    {t('tripday.next', { time: time(next.stop) ?? '' })}
                  </AppText>
                </View>
                {/* The number, then the passenger over the place (S8-TripDay); the place alone with no seat. */}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
                  {next.rider === null || next.stop.n === null ? null : (
                    <StopNumber n={next.stop.n} />
                  )}
                  <View style={{ flex: 1 }}>
                    {next.rider === null ? (
                      <AppText role="cardTitle">{next.stop.label}</AppText>
                    ) : (
                      <>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: theme.space['1'],
                          }}
                        >
                          <AppText
                            role="cardTitle"
                            accessibilityLabel={
                              next.rider.verified
                                ? `${next.rider.name}, ${t('common.verified')}`
                                : next.rider.name
                            }
                            style={{ flexShrink: 1 }}
                            testID="tripday.rider"
                          >
                            {next.rider.name}
                          </AppText>
                          <VerifiedBadge
                            verified={next.rider.verified}
                            variant="inline"
                            decorative
                          />
                        </View>
                        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
                          {next.stop.label}
                        </AppText>
                      </>
                    )}
                  </View>
                </View>
                {next.here === 'none' ? null : (
                  <View style={{ flexDirection: 'row', gap: theme.space['3'] }}>
                    <View style={{ flex: 1 }}>
                      <AppButton
                        label={next.here === 'done' ? t('tripday.here.sent') : t('tripday.here')}
                        variant="tertiary"
                        disabled={next.here !== 'ready' || actions.busy}
                        onPress={() => next.bookingId !== null && actions.here(next.bookingId)}
                        testID="tripday.here"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppButton
                        label={
                          next.absent === 'waiting' && next.absentOpensAt !== null
                            ? t('tripday.absent.at', { time: formatTime(next.absentOpensAt) })
                            : t('tripday.absent')
                        }
                        variant="tertiary"
                        disabled={next.absent !== 'ready' || actions.busy}
                        onPress={() =>
                          next.bookingId !== null &&
                          onAbsent(next.bookingId, next.rider?.name ?? null)
                        }
                        testID="tripday.absent"
                      />
                    </View>
                  </View>
                )}
                {next.code && next.bookingId !== null ? (
                  // a wrong answer, or the next passenger, remounts the field, so it comes back empty
                  <CodeEntry
                    key={`${next.bookingId}:${String(actions.codeMisses)}`}
                    locked={
                      (next.bookingId !== null && actions.codeLocked.has(next.bookingId)) ||
                      next.codeLocked
                    }
                    busy={actions.busy}
                    onSubmit={(digits) =>
                      next.bookingId !== null && actions.code(next.bookingId, digits)
                    }
                    onWithoutCode={() =>
                      next.bookingId !== null && actions.boardWithoutCode(next.bookingId)
                    }
                    onSkip={
                      next.codeSkippable
                        ? () => {
                            const id = next.bookingId;
                            if (id !== null) setSkipped((was) => new Set(was).add(id));
                          }
                        : undefined
                    }
                  />
                ) : null}
              </>
            )}
            {over !== undefined ||
            (next === null ? campusTime : time(next.stop)) === null ? null : (
              // the driver's times are the planned ones: no traffic has a part in them (05 M36)
              <>
                <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
                  {t('tripday.eta.estimate')}
                </AppText>
                {campusAt === undefined ? null : <LiveTrafficButton campus={campusAt} />}
              </>
            )}
          </View>
        }
        bar={bar}
      >
        <View style={{ paddingHorizontal: edge, gap: theme.space['2'] }}>
          {day.later.length === 0 ? null : (
            <>
              <SectionHeader title={t('tripday.others')} />
              {day.later.map((stop) => (
                <LaterStop
                  key={stop.seq}
                  n={stop.n}
                  riders={ridersAt(stop.seq)}
                  place={stop.label}
                  line={
                    time(stop) === null
                      ? stop.label
                      : t('tripday.row.at', { place: stop.label, time: time(stop) ?? '' })
                  }
                  spoken={rowLine(stop)}
                />
              ))}
            </>
          )}
          {day.campus === null ? null : (
            <>
              <Divider />
              <View
                accessible
                style={{
                  minHeight: theme.size.touchMin,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.space['3'],
                }}
              >
                <View
                  testID="tripday.campus-mark"
                  {...hiddenFromAccessibility}
                  style={{
                    width: theme.size.iconMd,
                    height: theme.size.iconMd,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: theme.radius.sm,
                    backgroundColor: theme.colors.primary,
                  }}
                >
                  <AppIcon name="campus" size="sm" color="onPrimary" />
                </View>
                <AppText role="secondary" style={{ flex: 1 }}>
                  {campusLine}
                </AppText>
              </View>
            </>
          )}
          {day.bar === 'navigate' || day.bar === 'start_running' ? (
            // A running trip can be ended (also one the clock started and the driver has not tapped yet) (03 TR-7): never beside Arrived, so a tap on it is a choice, and it asks first.
            <AppButton
              variant="text"
              label={t('tripday.interrupt')}
              onPress={onInterrupt}
              testID="tripday.interrupt"
            />
          ) : null}
        </View>
      </AppBottomSheet>
      {overlay}
    </View>
  );
}
