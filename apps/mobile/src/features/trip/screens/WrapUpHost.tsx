// M40 over the trip day (05 M40, S0-116; B38): the wrap-up opens as a sheet once the trip has arrived (or completed),
// for the driver and for a booked passenger alike, and Done closes it, as Android's Back does. It reads get_trip_wrap_up (useWrapUp) only
// while the trip is over (or, for a seat marked absent, under way or interrupted), and not at all before. Reopening the trip day reads it again and shows it again: the
// finished trip keeps its result. The route owns the trip and whether the sheet was closed (it outlives a failed
// trip read, which unmounts this host, and it hides the day from TalkBack while the sheet is up: the sheet's
// contract); this takes only what it needs of it. A seat the viewer may contest (M41) shows ContestSheet in this same
// sheet in place of the result (never a second modal over it: the bottom-sheet library's default stack minimises the
// sheet below and unmounts it, which hands the screen back to the wrap-up); Close returns to the result. A sent
// contest is remembered here (the seat reads "Under review" at once) and the result is read again.
import { tk } from '@cousj/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  ScrollView,
  useWindowDimensions,
  type View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { ContestReasonCode, TripContest } from '@cousj/schemas';
import { errorText, type ErrorText } from '../../../lib/errors';
import { MandatorySheet } from '../../../ui';
import { useTopOffset } from '../../../ui/RibbonFrame';
// From its own file, not the ratings index.
import { usePendingRatings } from '../../ratings/usePendingRatings';
import type { ContestOffer } from '../contest';
import { wrapUpView, type WrapUpViewer } from '../trip-wrap-up';
import { useNow } from '../useNow';
import { useOpenContest } from '../useOpenContest';
import { useTripContests, useWithdrawContest } from '../useWithdrawContest';
import { useWrapUp } from '../useWrapUp';
import { ContestSheet } from './ContestSheet';
import { WrapUpSheet } from './WrapUpSheet';

const NO_CONTESTS: readonly TripContest[] = [];
const REF_CONTEST = 'M41';
const TITLE_TO = tk('wrapup.title.noTime');
const TITLE_FROM = tk('wrapup.title.from.noTime');
const TITLE_ABSENT = tk('wrapup.title.absent');
const TITLE_DRIVER_MARK = tk('wrapup.title.driverMark');
const TITLE_UNDER_WAY = tk('wrapup.title.underWay');

export interface WrapUpHostProps {
  tripId: string;
  /** The trip's status as the page reads it. */
  status: string;
  viewer: WrapUpViewer;
  direction: 'to_campus' | 'from_campus';
  /** The trip's campus, short name. */
  campus: string;
  /** Its code, shown in the title. */
  campusCode?: string;
  /** Done was pressed: the route keeps this, so a failed re-read of the trip does not open the sheet again. */
  closed: boolean;
  onDone: () => void;
  /** « Rate » was pressed for one of this trip's rides still to rate (M48); without it nothing is read or offered. */
  onRate?: ((bookingId: string) => void) | undefined;
  /** A passenger marked absent reads and contests it while the trip is still under way (M41). */
  absent?: boolean;
  /**
   * The viewer's own part is over, or marked, while the trip still runs for others (a passenger dropped off, a
   * driver whose « Driver didn't come » waits for a contest): the sheet opens for it too, with the same result.
   */
  early?: boolean;
  /** The seat is under review: who was marked is not known until the result is read, so the title stays neutral. */
  review?: boolean;
  /** A seat the viewer can read completed (their own, or for the driver a rider's): see hasWrapUp. */
  completedSeat?: boolean;
}

/**
 * The sheet opens for a trip that has arrived, and for a cancelled one on which a seat had completed (interrupted
 * mid-way, TR-7: get_trip_wrap_up answers that seat's two parties); any other cancelled trip opens it only for a
 * no-show mark (below), and a lapsed trip has none.
 */
export const hasWrapUp = (status: string, completedSeat = false): boolean =>
  status === 'arrived' || status === 'completed' || (status === 'cancelled' && completedSeat);

/**
 * A trip the sheet may open for before it has arrived: it runs, or the driver interrupted it (`cancelled`) and the
 * viewer's seat carries a no-show mark, which stays contestable for 24 h (03 §4.7).
 */
const opensEarly = (status: string): boolean => status === 'in_progress' || status === 'cancelled';

/** Whether the sheet is up for this trip: it has arrived, or it runs (or was interrupted) and the viewer's part is marked or over. */
export const opensWrapUp = (status: string, underWay: boolean, completedSeat = false): boolean =>
  hasWrapUp(status, completedSeat) || (underWay && opensEarly(status));

export function WrapUpHost({
  tripId,
  status,
  viewer,
  direction,
  campus,
  campusCode,
  closed,
  onDone,
  onRate,
  absent = false,
  early = false,
  review = false,
  completedSeat = false,
}: WrapUpHostProps) {
  const { t } = useTranslation();
  const underWay = (absent || early) && opensEarly(status);
  const over = hasWrapUp(status, completedSeat) || underWay;
  const { query, refetch } = useWrapUp(tripId, over ? status : null);
  // get_trip does not say why a trip was cancelled, and only an interrupted one has a result: a refusal closes the
  // sheet, which has nothing to show.
  const noResult =
    status === 'cancelled' && query.status === 'error' && query.error.code === 'invalid_state';
  useEffect(() => {
    if (noResult && !closed) onDone();
  }, [noResult, closed, onDone]);
  const title = useRef<View>(null);
  const contestTitle = useRef<View>(null);
  const focusTitle = useCallback(() => {
    if (title.current !== null) AccessibilityInfo.sendAccessibilityEvent(title.current, 'focus');
  }, []);
  const now = useNow();
  // The contest sheet takes the place of the result while it is open. The offer chosen is kept whole, so the 30 s
  // clock tick cannot take the sheet (and what was typed) away under the member: the server answers a closed window.
  const [contesting, setContesting] = useState<ContestOffer | null>(null);
  // Contests sent from this phone and accepted, for the trip this host shows: the no-show ones by booking, and
  // whether the trip's late-arrival mark was contested (one mark for the trip, whichever seat the link was on).
  const [sent, setSent] = useState<{ tripId: string; ids: string[]; late: boolean }>({
    tripId,
    ids: [],
    late: false,
  });
  const mine = sent.tripId === tripId;
  const contested = useMemo(() => (mine ? sent.ids : []), [mine, sent.ids]);
  const lateContested = mine && sent.late;
  // Contests this phone took back (for the trip this host shows): the seat reads as closed at once, before the read.
  const [ended, setEnded] = useState<{ tripId: string; list: readonly TripContest[] }>({
    tripId,
    list: [],
  });
  const endedHere = ended.tripId === tripId ? ended.list : NO_CONTESTS;
  // The disputes table is read where it matters: a seat under review (its dispute id is what a withdrawal needs;
  // get_trip_wrap_up names none) or a mark that offers a contest (a withdrawn contest closes that mark for good). It
  // is read again after each read of the result. M41 "Withdraw the contest".
  const rows = useMemo(
    () =>
      query.status === 'ready'
        ? wrapUpView(query.wrapUp, {
            viewer,
            campus,
            campusCode,
            direction,
            now,
            contested,
            lateContested,
          })
        : null,
    [query, viewer, campus, campusCode, direction, now, contested, lateContested],
  );
  const needsContests =
    over &&
    query.status === 'ready' &&
    (query.wrapUp.bookings.some(
      (seat) =>
        seat.status === 'disputed' ||
        (seat.late?.mark === true && seat.late.markStatus === 'disputed'),
    ) ||
      // A contest sent from this phone is read too: it may have been taken back (here, with the answer lost, or on
      // another phone), and then the seat must not keep reading "under review".
      contested.length > 0 ||
      lateContested ||
      (rows?.seats.some((seat) => seat.contest !== null) ?? false));
  const read = useTripContests(tripId, needsContests, query);
  const contests = useMemo(() => [...endedHere, ...read], [endedHere, read]);
  const view = useMemo(
    () =>
      query.status === 'ready'
        ? wrapUpView(query.wrapUp, {
            viewer,
            campus,
            campusCode,
            direction,
            now,
            contested,
            lateContested,
            contests,
          })
        : null,
    [query, viewer, campus, campusCode, direction, now, contested, lateContested, contests],
  );
  const [refusal, setRefusal] = useState<ErrorText | null>(null);
  const [withdrawRefusal, setWithdrawRefusal] = useState<ErrorText | null>(null);
  const withdrawal = useWithdrawContest();
  // The refusal belongs to one dispute: it goes once that dispute reads as withdrawn (the write had committed after all).
  const refusedFor = useRef<string | null>(null);
  useEffect(() => {
    const id = refusedFor.current;
    if (id !== null && contests.some((c) => c.disputeId === id && c.status === 'withdrawn')) {
      refusedFor.current = null;
      setWithdrawRefusal(null);
    }
  }, [contests]);
  const onWithdraw = useCallback(
    async (disputeId: string) => {
      setWithdrawRefusal(null);
      const taken = contests.find((c) => c.disputeId === disputeId);
      const result = await withdrawal.withdraw(disputeId);
      if (result === null) return;
      if (!result.ok) {
        refusedFor.current = disputeId;
        setWithdrawRefusal(errorText(result.error, REF_CONTEST));
      } else if (taken !== undefined) {
        // The contest is over for good: forget that it was sent from this phone (the seat must read as the server
        // has it, not "under review") and keep it as withdrawn (no new contest link, whatever the next read says).
        setSent((was) =>
          was.tripId !== tripId
            ? was
            : {
                tripId,
                ids: was.ids.filter((id) => id !== taken.bookingId),
                late: taken.subject === 'late_arrival' ? false : was.late,
              },
        );
        setEnded((was) => ({
          tripId,
          list: [...(was.tripId === tripId ? was.list : []), { ...taken, status: 'withdrawn' }],
        }));
        focusTitle();
      }
      // The seat reads as the server has it now: back to the mark, or no longer open to withdraw.
      refetch();
    },
    [contests, withdrawal, refetch, tripId, focusTitle],
  );
  const contest = useOpenContest();
  // The sheet is as tall as its content up to the screen, so the contest scrolls inside a bound: without one the
  // tail (Send, Close) is clipped on a small phone or at a large text size, and the scrim does not close this sheet.
  const window = useWindowDimensions();
  // Not read while the sheet is closed, so it is read again when the sheet comes back from M48.
  // A completed seat can be rated before the trip arrives, or after it is interrupted (03 §3.14).
  const rateable = hasWrapUp(status, completedSeat) || (underWay && completedSeat);
  const pending = usePendingRatings(rateable && !closed && onRate !== undefined, status).query;
  const toRate = pending.status === 'ready' ? pending.rides.filter((r) => r.tripId === tripId) : [];
  const insets = useSafeAreaInsets();
  const head = useTopOffset(); // the ribbon's head, status bar included, is above the sheet's page
  // Less the sheet's 48 dp handle row.
  const contestMaxHeight = window.height - head - insets.top - insets.bottom - 48;
  const onContest = useCallback((chosen: ContestOffer) => {
    setRefusal(null);
    setContesting(chosen);
  }, []);
  const closeContest = useCallback(() => {
    setContesting(null);
    setRefusal(null);
  }, []);
  // Focus follows the sheet's content: the contest's title when it shows, the result's title when it goes.
  const wasContesting = useRef(false);
  useEffect(() => {
    const ref = contesting !== null ? contestTitle : wasContesting.current ? title : null;
    wasContesting.current = contesting !== null;
    if (ref?.current != null) AccessibilityInfo.sendAccessibilityEvent(ref.current, 'focus');
  }, [contesting]);
  // Android's back button leaves the contest for the result (on the result Back does what Done does); the most
  // recent listener runs first, so this one answers before MandatorySheet's.
  const inContest = contesting !== null;
  useEffect(() => {
    if (!inContest) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!contest.submitting) closeContest();
      return true;
    });
    return () => subscription.remove();
  }, [inContest, contest.submitting, closeContest]);
  const send = async (input: { reasonCode: ContestReasonCode; note: string }) => {
    if (contesting === null) return;
    setRefusal(null);
    const result = await contest.open({
      bookingId: contesting.bookingId,
      subject: contesting.subject,
      reasonCode: input.reasonCode,
      note: input.note,
    });
    if (result === null) return;
    if (result.ok) {
      const late = contesting.subject === 'late_arrival';
      setSent((was) => {
        const before = was.tripId === tripId ? was : { tripId, ids: [], late: false };
        return {
          tripId,
          ids: late ? before.ids : [...before.ids, contesting.bookingId],
          late: before.late || late,
        };
      });
      setContesting(null);
      refetch();
      return;
    }
    setRefusal(errorText(result.error, REF_CONTEST));
    // The result the member sees is stale when the server says the mark is no longer open to contest.
    if (result.error.code === 'invalid_state' || result.error.code === 'too_late') refetch();
  };
  if (!over) return null;
  return (
    <MandatorySheet
      visible={!closed}
      onOpen={focusTitle}
      onBack={inContest ? undefined : onDone}
      testID="wrapup.sheet"
    >
      {contesting === null ? (
        <WrapUpSheet
          view={view}
          query={query}
          fallbackTitle={
            underWay && review
              ? t(TITLE_UNDER_WAY)
              : underWay && absent
                ? t(TITLE_ABSENT)
                : underWay && viewer === 'driver'
                  ? t(TITLE_DRIVER_MARK)
                  : // an interrupted trip never claims an arrival
                    t(direction === 'to_campus' && status !== 'cancelled' ? TITLE_TO : TITLE_FROM, {
                      campus,
                    })
          }
          onRetry={refetch}
          onDone={onDone}
          viewer={viewer}
          onContest={onContest}
          onWithdraw={(disputeId) => void onWithdraw(disputeId)}
          withdrawing={withdrawal.withdrawing}
          withdrawError={
            withdrawRefusal === null ? undefined : t(withdrawRefusal.key, withdrawRefusal.params)
          }
          titleRef={title}
          toRate={toRate.map((r) => ({ bookingId: r.bookingId, name: r.other.name }))}
          onRate={onRate}
        />
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{ maxHeight: contestMaxHeight }}
          testID="contest.sheet"
        >
          <ContestSheet
            subject={contesting.subject}
            until={new Date(contesting.until)}
            submitting={contest.submitting}
            error={refusal === null ? undefined : t(refusal.key, refusal.params)}
            onSubmit={(input) => void send(input)}
            onClose={closeContest}
            titleRef={contestTitle}
          />
        </ScrollView>
      )}
    </MandatorySheet>
  );
}
