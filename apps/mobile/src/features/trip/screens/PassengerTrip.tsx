// M26 for a member who is not the trip's driver, wired (05 M26, M27, M35; S0-95, S0-110; B31). The trip route
// reads get_trip and passes its requester page, or null when the server answers not_found (it does for a
// prospect). With a page it shows "Request pending" and Withdraw request. With none it shows the trip M23 showed,
// from the find session, and Request a seat, which opens M27 in a sheet and sends create_ride_request with the
// searched point and the trimmed note. After a send or a withdrawal the route reads get_trip
// again (onChanged), and after a refusal that says the request changed elsewhere too (onClosed). The driver row opens M35 in a sheet, with the faculty,
// Report and Block once get_trip names the driver. A trip neither read knows, or one whose driver the server
// hides, is "no longer available".
import type {
  PersonCard,
  PassengerTrip as BookedTrip,
  RequesterTrip,
  SearchAreaStop,
  SearchPointStop,
  SearchStop,
  SearchTrip,
} from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import { useRouter, type Href } from 'expo-router';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText, type ErrorText } from '../../../lib/errors';
import { formatDate, formatWeekday, formatWeekdays } from '../../../lib/time';
import { bookedTripMap, requesterTripMap, searchTripMap, TripRouteMap } from '../../../map';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar, EmptyState, ModalSheet } from '../../../ui';
import { useChats } from '../../chat';
import { OfflineNotice } from '../../connection';
import { opensTripDay } from '../../home/trip-day-entry';
import {
  forgetProspect,
  heldProspect,
  holdProspect,
  releaseProspect,
  prospectTrip,
  type Prospect,
} from '../../find';
import { PersonCardScreen, usePersonCard } from '../../profile';
import { useRequestSeat, useWithdrawRequest } from '../request-mutations';
import { changeRows } from '../trip-change';
import { useBookingCancelTerms, useCancelBooking, useWeeklySeat } from '../trip-writes';
import { useCancelledSeat } from '../useCancelledSeat';
import { useNow } from '../useNow';
import { useKeepSeat, useTripChange, type ChangeQuery } from '../useTripChange';
import { CancelledSeatPage } from './CancelledSeatPage';
import { PassengerCancelSheet } from './PassengerCancelSheet';
import { NotificationsPromptHost } from '../../notifications/NotificationsPromptHost';
import { RequestSeatSheet, type RequestStop } from './RequestSeatSheet';
import { TripChangeSheet } from './TripChangeSheet';
import { prospectStops, type ProspectStops } from '../prospect-stops';
import { TripCostShare } from '../../cost-share';
import { SeatWalletNote } from '../../wallet';
import { TripCar } from '../../vehicles';
import { TripDetailSheet, type TripDetailSheetProps } from './TripDetailSheet';

/** The error reference of M27's and M26's refusals (05 §4.4). */
const REF_REQUEST = 'M27';
const REF_PAGE = 'M26';
const REF_CANCEL = 'M31';
const REF_CHANGES = 'M32';
/** The refusals that mean the request shown was answered, taken back or closed elsewhere (05 §4.4). */
const CLOSED: ReadonlySet<string> = new Set(['invalid_state', 'too_late']);
const CLOSED_TEXT = { key: tk('request.closed.text'), params: {} } as const;
/** The refusal that means the terms shown are no longer the server's (cancel_booking, BK-9). */
const TERMS_CHANGED = 'late_fee_not_acknowledged';
const SECONDS_PER_MINUTE = 60;

export interface PassengerTripProps {
  tripId: string;
  /**
   * get_trip's page for a member with a request on the trip, or (B38) a booked seat on it; null when get_trip
   * answered not_found.
   */
  page: RequesterTrip | BookedTrip | null;
  /** Asks the route to read get_trip again, after a write that worked (a request sent or taken back). */
  onChanged: () => void;
  /** Asks the route to read it again after a refusal that says the page is out of date: nothing was saved. */
  onClosed: () => void;
  /** The route's word about the page itself (05 §4.1 S-ERR), passed to the sheet's head. */
  notice?: ReactNode;
  /** A write on this page worked and no read has answered since. */
  unreadWrite?: boolean;
  /** get_trip has answered since the last write here. */
  readSinceWrite?: boolean;
  /** The clock, for "Today" and "Tomorrow"; the current time when left out. */
  now?: Date;
  /** Opens the driver's card at once (M23's driver row). */
  showDriver?: boolean;
  /**
   * Opens M32 at once when the seat's trip has a change to review: the route's `sheet=changes`, set by a tap on a
   * trip.edited notice or push. Asked once, when the page first shows: a trip with no change, or one reviewed since,
   * opens nothing, and a later edit does not open it unasked.
   */
  openChanges?: boolean;
  /** The driver's live time at a booked passenger's pickup (B38b): the range is drawn around it, not the planned one. */
  livePickupAt?: Date | undefined;
}

type CardTrip = TripDetailSheetProps['trip'];

interface Shown {
  trip: CardTrip;
  driver: { name: string; verified: boolean } & Pick<PersonCard, 'rating' | 'reliability'>;
  /** get_trip's driver id, for M35's faculty, Report and Block; null for a prospect, whose search row has none. */
  driverId: string | null;
  /** "Monday" or "Mon · Wed · Fri": the weekdays the driver makes this trip, for the person card (B29); null for a one-off. */
  weeklyDays: string | null;
  /** This trip's weekday, "Monday", when it repeats weekly (M27's "Every Monday"). */
  weeklyOn?: string;
  /** The request sheet's stop, for a prospect only. */
  stop: RequestStop | null;
  /** The pending request's id, for a requester only. */
  requestId: string | null;
  /** The booking's id, for a booked passenger only (M31's Cancel my seat). */
  bookingId: string | null;
  /** The caller's seat state, for a booked passenger only (B38). */
  seat: BookedTrip['myBooking']['status'] | null;
  pickup: Prospect['place'] | null;
  /** The route as text (05 P3): for a viewer without a seat only; a booked passenger is named the riders elsewhere. */
  stops: ProspectStops | null;
}

/** The departure's old and new times of the last change, or null while it is not read or moved none. */
function movedDeparture(query: ChangeQuery): { old: Date; new: Date } | null {
  if (query.status !== 'ready') return null;
  const { departure } = changeRows(query.change, 'to_campus');
  return departure === null || departure.old === null
    ? null
    : { old: departure.old, new: departure.new };
}

/**
 * The weekly seat is for the trip's own day, not every day the driver makes. A trip moved to a day the weekly
 * trip does not run offers none, since no accept could give it.
 */
function weeklyOnOf(days: readonly number[] | null, departureAt: string): string | undefined {
  const day = formatWeekday(new Date(departureAt), 'long');
  return days?.some((d) => formatWeekdays([d]) === day) === true ? day : undefined;
}

function fromPage(
  page: RequesterTrip | BookedTrip,
  unnamedArea: string,
  liveAt: Date | undefined,
): Shown | null {
  if (page.driver === null) return null;
  const driver = {
    name: `${page.driver.firstName} ${page.driver.lastName}`,
    verified: page.driver.verified,
  };
  const weeklyDays = formatWeekdays(page.seriesWeekdays);
  const base = {
    campus: { shortName: page.campus.shortName, code: page.campus.code },
    driver,
    seatsLeft: page.seatsLeft,
    departureAt: new Date(page.departureAt),
  };
  // A booked seat's pickup is its stop's planned time, and the card centres its range on the later of that and
  // the stop's promise (03 §3.7); a request's is the server's estimate at the caller's pin.
  const pickupEtaAt =
    page.relation === 'passenger' ? page.myBooking.plannedEtaAt : page.estPickupEtaAt;
  const promisedAt = page.relation === 'passenger' ? page.myBooking.promisedAt : null;
  let trip: CardTrip;
  if (page.direction === 'from_campus') {
    trip = { ...base, direction: 'from_campus', departsAt: new Date(page.departureAt) };
  } else {
    if (page.latestArrivalAt === null) return null;
    trip = {
      ...base,
      direction: 'to_campus',
      pickupEtaAt: liveAt ?? new Date(pickupEtaAt ?? page.departureAt),
      ...(promisedAt === null ? {} : { promisedPickupAt: new Date(promisedAt) }),
      latestArrivalAt: new Date(page.latestArrivalAt),
    };
  }
  return page.relation === 'passenger'
    ? {
        trip,
        driver,
        driverId: page.driver.id,
        weeklyDays,
        stop: null,
        requestId: null,
        bookingId: page.myBooking.id,
        seat: page.myBooking.status,
        pickup: null,
        stops: null,
      }
    : {
        trip,
        driver,
        driverId: page.driver.id,
        weeklyDays,
        stop: null,
        requestId: page.myRequest.id,
        bookingId: null,
        seat: null,
        pickup: null,
        stops: prospectStops({
          direction: page.direction,
          departureAt: page.departureAt,
          latestArrivalAt: page.latestArrivalAt,
          campus: page.campus.shortName,
          originLabel: page.ends[0].label,
          middle: page.stops,
          unnamedArea,
        }),
      };
}

const isMiddle = (stop: SearchStop): stop is SearchAreaStop | SearchPointStop =>
  stop.type !== 'end';

/** The departure's place on a search row: its origin end, or the home label the row carries. */
function originOf(row: SearchTrip): string {
  for (const stop of row.stops)
    if (stop.type === 'end' && stop.kind === 'origin') return stop.label;
  return row.homeLabel;
}

function fromProspect({ trip: row, campus, place }: Prospect, unnamedArea: string): Shown | null {
  const stops = prospectStops({
    direction: row.direction,
    departureAt: row.departureAt,
    latestArrivalAt: row.latestArrivalAt,
    campus: campus.shortName,
    originLabel: originOf(row),
    middle: row.stops.filter(isMiddle),
    unnamedArea,
  });
  const driver = {
    name: `${row.driver.firstName} ${row.driver.lastName}`,
    verified: row.driver.verified,
    ...(row.driver.rating === undefined ? {} : { rating: row.driver.rating }),
    ...(row.driver.reliability === undefined ? {} : { reliability: row.driver.reliability }),
  };
  const base = {
    campus,
    driver,
    seatsLeft: row.seatsLeft,
    departureAt: new Date(row.departureAt),
  };
  if (row.direction === 'from_campus') {
    return {
      trip: { ...base, direction: 'from_campus', departsAt: new Date(row.departureAt) },
      driver,
      driverId: null,
      weeklyDays: formatWeekdays(row.seriesWeekdays),
      weeklyOn: weeklyOnOf(row.seriesWeekdays, row.departureAt),
      stop: { direction: 'from_campus', label: place.label },
      requestId: null,
      bookingId: null,
      seat: null,
      pickup: place,
      stops,
    };
  }
  if (row.latestArrivalAt === null) return null;
  const pickupEtaAt = new Date(row.estPickupEtaAt ?? row.departureAt);
  return {
    trip: {
      ...base,
      direction: 'to_campus',
      pickupEtaAt,
      latestArrivalAt: new Date(row.latestArrivalAt),
    },
    driver,
    driverId: null,
    weeklyDays: formatWeekdays(row.seriesWeekdays),
    weeklyOn: weeklyOnOf(row.seriesWeekdays, row.departureAt),
    stop: {
      direction: 'to_campus',
      label: place.label,
      pickupEtaAt,
      // The server's added seconds, shown in whole minutes (04 §2.3 detour_min_display).
      detourMinDisplay: Math.round(row.estDetourS / SECONDS_PER_MINUTE),
    },
    requestId: null,
    bookingId: null,
    seat: null,
    pickup: place,
    stops,
  };
}

/** The booked seat's chat: its id once found, or the way to read the chats again after a failed read. */
type FoundChat = { id: string } | { retry: () => void } | null;

/**
 * Finds the booked seat's chat among the member's own (M14's read), as the trip day does. Drawn for a booked seat
 * only, so a prospect's or a requester's page reads no chats.
 */
function DriverChat({ tripId, onFound }: { tripId: string; onFound: (chat: FoundChat) => void }) {
  const { query, retry } = useChats();
  const id =
    query.status === 'ready'
      ? (query.conversations.find(
          (c) => c.trip.id.toLowerCase() === tripId.toLowerCase() && c.role === 'passenger',
        )?.id ?? null)
      : null;
  const failed = query.status === 'error' && query.retrying !== true;
  useEffect(
    () => onFound(id !== null ? { id } : failed ? { retry } : null),
    [id, failed, retry, onFound],
  );
  return null;
}

/** M35 for the trip's driver: the faculty comes from get_person_card, read only while the card is open. */
function DriverCard({
  driver,
  driverId,
  open,
  weeklyDays,
  onLeave,
  tripId,
}: {
  tripId: string;
  driver: Shown['driver'];
  driverId: string | null;
  open: boolean;
  weeklyDays: string | null;
  onLeave: () => void;
}) {
  const router = useRouter();
  const { query } = usePersonCard(open && driverId !== null ? driverId : '');
  // The sheet closes first, so it is not left over the page it opens.
  const go = (to: Href) => {
    onLeave();
    router.push(to);
  };
  return (
    <PersonCardScreen
      fullName={driver.name}
      verified={driver.verified}
      faculty={query.status === 'ready' ? (query.card.faculty?.name ?? null) : null}
      weeklyDays={weeklyDays}
      // A prospect has no card read: the searched row carries them.
      rating={query.status === 'ready' ? query.card.rating : driver.rating}
      reliability={query.status === 'ready' ? query.card.reliability : driver.reliability}
      onClose={onLeave}
      car={open ? <TripCar tripId={tripId} onCard /> : null}
      {...(driverId === null
        ? {}
        : {
            onReport: () => go(`/report/new?subject=user&id=${driverId}`),
            onBlock: () => go(`/block/${driverId}`),
          })}
    />
  );
}

export function PassengerTrip({
  tripId,
  page,
  onChanged,
  onClosed,
  now: givenNow,
  showDriver = false,
  openChanges = false,
  notice,
  unreadWrite = false,
  readSinceWrite = false,
  livePickupAt,
}: PassengerTripProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const router = useRouter();
  const [chat, setChat] = useState<FoundChat>(null);
  // Ticks, so a page left open shows the trip day's action as T-60 passes.
  const clock = useNow();
  const now = givenNow ?? clock;
  const requestSeat = useRequestSeat();
  /** The amount M27 draws, sent with the request; a dearer one is refused and read again (x3 §3.3). */
  const shownShare = useRef<number | undefined>(undefined);
  // Also as state: the wallet's lines under the price read it while the sheet is drawn.
  const [askShare, setAskShare] = useState<number | undefined>(undefined);
  const onShownShare = useCallback((minor: number | undefined) => {
    shownShare.current = minor;
    setAskShare(minor);
  }, []);
  const [shareRevision, setShareRevision] = useState(0);
  const withdrawRequest = useWithdrawRequest();
  const [card, setCard] = useState(showDriver);
  const [asking, setAsking] = useState(false);
  /** A request was sent from this page: the notifications question may come (S0-95). */
  const [requested, setRequested] = useState(false);
  // The request just sent: until a read answers, it stands for the server's.
  const [sent, setSent] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<ErrorText | null>(null);
  const [refusal, setRefusal] = useState<ErrorText | typeof CLOSED_TEXT | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<ErrorText | null>(null);
  /** "Seat cancelled…": kept at the page level, since the next read of get_trip no longer finds the seat. */
  const [cancelled, setCancelled] = useState<string | null>(null);
  /** The trip whose seat the member cancelled on this page: known, so no row is read for it (the snackbar's text is not). */
  const [cancelledHere, setCancelledHere] = useState<string | null>(null);
  const [sheetHeight, setSheetHeight] = useState(0);
  /** M32 is open over the trip. */
  const [reviewing, setReviewing] = useState(false);
  /** The route's ask for M32 was seen (once). */
  const [askedChanges, setAskedChanges] = useState(false);
  const [keepError, setKeepError] = useState<ErrorText | null>(null);

  // A request sent here has its row set aside; only this page draws from it, and only until a read answers.
  if (sent !== null && (page !== null || readSinceWrite)) setSent(null);
  // A page that itself showed the pending request still draws the row once the request goes: it may have been
  // withdrawn elsewhere. A page opened afterwards does not.
  const [sawRequest, setSawRequest] = useState(false);
  if (page?.relation === 'requester' && !sawRequest) setSawRequest(true);
  const prospect =
    page !== null
      ? null
      : (prospectTrip(tripId) ?? (sent !== null || sawRequest ? heldProspect(tripId) : null));
  // A seat the driver cancelled (get_trip no longer finds it): the member's own Trips row says so and why, and it
  // wins over the trip the search remembers.
  const cancelledSeat = useCancelledSeat(tripId, now, page === null && cancelledHere !== tripId);
  const unnamedArea = t('trip.stops.area.unnamed');
  // With a seat, the search row is over: once the seat is gone the trip is unavailable, not offered again.
  const seated = page?.relation === 'passenger';
  useEffect(() => {
    if (seated) forgetProspect(tripId);
  }, [seated, tripId]);
  // With a request seen or sent here the row is set aside: if the request disappears (a cancel, a removal), no page
  // opened afterwards offers "Request a seat" again. A withdrawal on this page puts it back.
  const requesting = page?.relation === 'requester' || sent !== null;
  useEffect(() => {
    if (requesting) holdProspect(tripId);
  }, [requesting, tripId]);
  const shown =
    page !== null
      ? fromPage(page, unnamedArea, livePickupAt)
      : prospect === null
        ? null
        : fromProspect(prospect, unnamedArea);
  const seatKey = `${page?.relation ?? 'none'}:${shown?.seat ?? ''}:${String(page?.editSeq ?? '')}`;
  // The route behind the sheet: the booked or requester's page, or the row M23 showed with the point the member searched.
  const map = useMemo(() => {
    if (page !== null)
      return page.relation === 'passenger' ? bookedTripMap(page) : requesterTripMap(page);
    if (prospect === null) return null;
    const { trip, campus, place } = prospect;
    return searchTripMap([trip], trip.tripId, campus.code, place);
  }, [page, prospect]);

  // A request the server now holds (a first answer that was lost, or asked on another phone) closes M27, so it does
  // not open again unasked once that request is taken back.
  if (page !== null && asking) setAsking(false);
  // A trip that went takes M27 and the driver's card with it, so neither opens unasked if the trip comes back.
  if (shown === null && asking) setAsking(false);
  if (shown === null && card) setCard(false);

  const bookingId = shown?.bookingId ?? null;
  // A seat that went takes M31 with it, so a later seat does not open it unasked.
  if (bookingId === null && cancelling) setCancelling(false);
  const cancelTerms = useBookingCancelTerms(bookingId ?? '', cancelling && bookingId !== null);
  const cancelBooking = useCancelBooking();
  const weeklySeat = useWeeklySeat(bookingId ?? '', cancelling && bookingId !== null);
  /** "Stop my weekly seat" is chosen; each opening starts on this day alone. */
  const [stopWeekly, setStopWeekly] = useState(false);
  const weekly = weeklySeat.query.status === 'ready' && stopWeekly;
  // M32: the driver's change the passenger has not reviewed, on a confirmed seat only (get_trip's `changed`).
  const booked = page?.relation === 'passenger' ? page : null;
  const changed = booked !== null && booked.myBooking.changed && shown?.seat === 'confirmed';
  const tripDayOpen =
    booked !== null &&
    opensTripDay(
      {
        side: 'riding',
        status: booked.myBooking.status,
        tripStatus: booked.status,
        departsAt: booked.departureAt,
      },
      now,
    );
  const tripChange = useTripChange(bookingId ?? '', booked?.editSeq ?? 0, changed);
  const keepSeat = useKeepSeat();
  // The page was opened from a notice (`openChanges`): M32 opens once, when the page first shows, and only for a seat
  // that is still changed. A remount of this page (a failed read, then Try again) asks again.
  if (openChanges && !askedChanges) {
    setAskedChanges(true);
    if (changed) setReviewing(true);
  }
  // A trip no longer changed (kept on another device, or the answer of a keep that timed out) closes M32, so a later
  // edit does not open it unasked or show an old refusal.
  if (!changed && (reviewing || keepError !== null)) {
    setReviewing(false);
    setKeepError(null);
  }

  // The snackbar sits just above the sheet, over the map (as M28's does); with no sheet (the seat is gone) it sits at the bottom inset.
  const message = refusal === null ? (cancelled ?? '') : t(refusal.key, refusal.params);
  const snackbarAt = (offset: number) => (
    <View
      pointerEvents="box-none"
      testID="trip.snackbar-slot"
      style={{
        position: 'absolute',
        top: theme.space['0'],
        start: theme.space['0'],
        end: theme.space['0'],
        bottom: offset,
      }}
    >
      <AppSnackbar
        visible={message !== ''}
        message={message}
        onDismiss={() => {
          setRefusal(null);
          setCancelled(null);
        }}
        testID="trip.refusal"
      />
    </View>
  );

  // A seat the driver cancelled: its page is the state M26 draws, in place of "no longer available" or the trip the
  // search remembers. While the row is read, a page with no trip waits blank, and one the search remembers shows it.
  const stateOnly = (body: ReactNode) => (
    <View
      style={{
        flex: 1,
        justifyContent: 'center',
        backgroundColor: theme.colors.surface,
      }}
    >
      <View style={{ paddingHorizontal: theme.space['4'] }}>
        {notice}
        <OfflineNotice loaded />
      </View>
      {body}
      {snackbarAt(bottom)}
    </View>
  );
  if (cancelledSeat.status === 'cancelled') {
    return stateOnly(<CancelledSeatPage seat={cancelledSeat.seat} />);
  }
  if (shown === null) {
    return stateOnly(
      cancelledSeat.status === 'loading' ? null : (
        <EmptyState
          icon="status.info"
          text={t('trip.unavailable')}
          primary={{ label: t('notFound.goHome'), onPress: () => router.dismissTo('/') }}
          testID="trip.unavailable"
        />
      ),
    );
  }

  const onConfirmCancel = () => {
    if (bookingId === null || cancelTerms.query.status !== 'ready') return;
    setCancelError(null);
    void cancelBooking
      .cancel({
        bookingId,
        ackLate: cancelTerms.query.terms.countsAsLate,
        ...(weekly ? { weekly: true } : {}),
      })
      .then((result) => {
        if (result === null) return;
        if (result.ok) {
          setCancelling(false);
          setCancelled(
            t(weekly ? tk('trip.cancel.seat.weekly.done') : tk('trip.cancel.seat.done'), {
              name: shown.driver.name,
            }),
          );
          setCancelledHere(tripId);
          onChanged();
          return;
        }
        setCancelError(errorText(result.error, REF_CANCEL));
        if (result.error.code === TERMS_CHANGED) cancelTerms.refetch();
        // The driver may have ended the weekly seat under the sheet: read it again, so the choice goes.
        if (weekly && result.error.code === 'invalid_input') weeklySeat.refetch();
        // The seat or the trip moved on under the page (05 §4.4 `invalid_state`: refetch).
        if (result.error.code === 'invalid_state') onClosed();
      });
  };

  const onKeepSeat = () => {
    if (bookingId === null || tripChange.query.status !== 'ready') return;
    setKeepError(null);
    void keepSeat.keep({ bookingId, editSeq: tripChange.query.change.editSeq }).then((result) => {
      if (result === null) return;
      if (result.ok) {
        setReviewing(false);
        onChanged();
        return;
      }
      setKeepError(errorText(result.error, REF_CHANGES));
    });
  };

  // "Cancel for free" is M31 on the server's terms, which are free after a change the passenger has not reviewed.
  const onCancelFree = () => {
    setReviewing(false);
    setCancelError(null);
    setStopWeekly(false);
    setCancelling(true);
  };

  const onSubmit = ({ note, weekly }: { note: string; weekly?: true }) => {
    if (shown.pickup === null) return;
    setRequestError(null);
    const expectedPriceMinor = shownShare.current;
    const ask = {
      tripId,
      pickup: shown.pickup,
      note,
      ...(weekly ? { weekly } : {}),
      ...(expectedPriceMinor === undefined ? {} : { expectedPriceMinor }),
    };
    void requestSeat.request(ask).then((result) => {
      if (result === null) return;
      if (result.ok) {
        setAsking(false);
        setRequested(true);
        setSent(result.requestId);
        onChanged();
        return;
      }
      const refused = errorText(result.error, REF_REQUEST);
      // Already asked for (05 §4.4: open the existing request): the page read again shows it.
      if (result.error.code === 'duplicate_request') {
        setAsking(false);
        setRefusal(refused);
        onClosed();
        return;
      }
      // Gone (05 §4.4 `not_found` → M68): the row M23 showed is out of date, so the sheet closes and it goes.
      if (result.error.code === 'not_found') {
        setAsking(false);
        setRefusal(refused);
        forgetProspect(tripId);
        onClosed();
        return;
      }
      // The sheet stays open: the amount is read again, as the refusal may be about it (dearer, or switched off).
      setShareRevision((n) => n + 1);
      setRequestError(refused);
    });
  };

  const requestId = shown.requestId ?? (unreadWrite ? sent : null);

  const onWithdraw = () => {
    if (requestId === null) return;
    setRefusal(null);
    void withdrawRequest.withdraw(requestId).then((result) => {
      if (result === null) return;
      if (result.ok) {
        releaseProspect(tripId);
        setSent(null);
        onChanged();
        return;
      }
      if (CLOSED.has(result.error.code)) {
        setRefusal(CLOSED_TEXT);
        onClosed();
        return;
      }
      setRefusal(errorText(result.error, REF_PAGE));
    });
  };

  const viewer: TripDetailSheetProps['viewer'] =
    shown.seat !== null
      ? {
          role: 'booked',
          status: shown.seat,
          onMessage:
            chat === null
              ? null
              : 'retry' in chat
                ? chat.retry
                : () =>
                    router.push({
                      pathname: '/chat/[conversationId]',
                      params: { conversationId: chat.id },
                    }),
          ...(tripDayOpen
            ? {
                onTripDay: () =>
                  router.push({ pathname: '/trip/[tripId]/day', params: { tripId } }),
              }
            : {}),
          onCancel: () => {
            setCancelError(null);
            setStopWeekly(false);
            setCancelling(true);
          },
          ...(changed
            ? {
                change: {
                  moved: movedDeparture(tripChange.query),
                  onReview: () => {
                    setKeepError(null);
                    setReviewing(true);
                  },
                },
              }
            : {}),
        }
      : requestId === null
        ? {
            role: 'prospect',
            onRequest: () => {
              setRequestError(null);
              setAsking(true);
            },
          }
        : { role: 'requested', onWithdraw, withdrawing: withdrawRequest.submitting };

  return (
    <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: theme.colors.surface }}>
      {map === null ? null : <TripRouteMap data={map} sheetHeight={sheetHeight} />}
      {shown.seat === null ? null : <DriverChat tripId={tripId} onFound={setChat} />}
      <TripDetailSheet
        notice={notice}
        trip={shown.trip}
        viewer={viewer}
        now={now}
        onDriverPress={() => setCard(true)}
        // Read again when the seat changes (the plate is the server's to give or to hold back, X1-2) and when the
        // driver edits the trip, which may change the car.
        car={
          <Fragment>
            {/* The amount also follows who else is on board and where the trip stands. */}
            <TripCostShare
              key={[seatKey, page?.routeVersion, page?.status, shown.trip.seatsLeft].join(':')}
              tripId={tripId}
              revision={shareRevision}
              // The amount already counts a rider with no seat yet, so the last free seat is theirs.
              canDrop={
                (shown.trip.seatsLeft ?? 0) > (shown.seat === null ? 1 : 0) &&
                (page === null || page.status === 'scheduled')
              }
            />
            <TripCar key={seatKey} tripId={tripId} />
          </Fragment>
        }
        stops={shown.stops ?? undefined}
        onSheetHeight={setSheetHeight}
      />
      {shown.stop === null ? null : (
        <ModalSheet
          visible={asking}
          busy={requestSeat.submitting}
          onDismiss={() => setAsking(false)}
          testID="trip.request.sheet"
        >
          <RequestSeatSheet
            driverName={shown.driver.name}
            departureAt={shown.trip.departureAt}
            campus={shown.trip.campus}
            stop={shown.stop}
            now={now}
            weeklyOn={shown.weeklyOn}
            weeklyPreset={prospect?.weekly === true}
            cost={
              <Fragment>
                <TripCostShare
                  tripId={tripId}
                  ask
                  onShown={onShownShare}
                  revision={shareRevision}
                />
                {askShare === undefined || askShare <= 0 ? null : (
                  <SeatWalletNote priceMinor={askShare} />
                )}
              </Fragment>
            }
            onSubmit={onSubmit}
            onClose={() => setAsking(false)}
            submitting={requestSeat.submitting}
            error={requestError === null ? undefined : t(requestError.key, requestError.params)}
          />
        </ModalSheet>
      )}
      <NotificationsPromptHost show={requested} context="request" name={shown.driver.name} />
      <ModalSheet visible={card} onDismiss={() => setCard(false)} testID="trip.driver.sheet">
        <DriverCard
          tripId={tripId}
          driver={shown.driver}
          driverId={shown.driverId}
          open={card}
          weeklyDays={shown.weeklyDays}
          onLeave={() => setCard(false)}
        />
      </ModalSheet>
      {booked === null || !changed ? null : (
        <TripChangeSheet
          visible={reviewing}
          query={tripChange.query}
          driverName={shown.driver.name}
          departureAt={shown.trip.departureAt}
          direction={booked.direction}
          campus={booked.campus.shortName}
          keeping={keepSeat.submitting}
          error={keepError === null ? undefined : t(keepError.key, keepError.params)}
          onKeep={onKeepSeat}
          onCancelFree={onCancelFree}
          onDismiss={() => setReviewing(false)}
          onRetry={tripChange.refetch}
        />
      )}
      {bookingId === null ? null : (
        <PassengerCancelSheet
          visible={cancelling}
          terms={cancelTerms.query}
          driverName={shown.driver.name}
          submitting={cancelBooking.submitting}
          error={cancelError === null ? undefined : t(cancelError.key, cancelError.params)}
          onConfirm={onConfirmCancel}
          onKeep={() => setCancelling(false)}
          onRetry={cancelTerms.refetch}
          weeklyRead={weeklySeat.query}
          onRetryWeekly={weeklySeat.refetch}
          weekly={
            weeklySeat.query.status !== 'ready'
              ? undefined
              : {
                  date: formatDate(shown.trip.departureAt),
                  stop: stopWeekly,
                  onStop: setStopWeekly,
                }
          }
        />
      )}
      {snackbarAt(Math.max(sheetHeight, bottom))}
    </View>
  );
}
