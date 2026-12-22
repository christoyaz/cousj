// M40 over the trip day (05 M40, S0-116; B38): the wrap-up opens as a sheet once the trip has arrived (or completed),
// for the driver and for a booked passenger alike, and Done closes it. It reads get_trip_wrap_up (useWrapUp) only
// while the trip is over, and not at all before. Reopening the trip day reads it again and shows it again: the
// finished trip keeps its result. The route owns the trip and whether the sheet was closed (it outlives a failed
// trip read, which unmounts this host, and it hides the day from TalkBack while the sheet is up: the sheet's
// contract); this takes only what it needs of it. A seat the viewer may contest (M41) shows ContestSheet in this same
// sheet in place of the result (never a second modal over it: the bottom-sheet library's default stack minimises the
// sheet below and unmounts it, which hands the screen back to the wrap-up); Close returns to the result. A sent
// contest is remembered here (the seat reads "Under review" at once) and the result is read again.
import { tokens } from '@cousj/design-tokens';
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
import type { ContestReasonCode } from '@cousj/schemas';
import { errorText, type ErrorText } from '../../../lib/errors';
import { MandatorySheet } from '../../../ui';
import type { ContestOffer } from '../contest';
import { wrapUpView, type WrapUpViewer } from '../trip-wrap-up';
import { useNow } from '../useNow';
import { useOpenContest } from '../useOpenContest';
import { useWrapUp } from '../useWrapUp';
import { ContestSheet } from './ContestSheet';
import { WrapUpSheet } from './WrapUpSheet';

const REF_CONTEST = 'M41';
const TITLE_TO = tk('wrapup.title.noTime');
const TITLE_FROM = tk('wrapup.title.from.noTime');

export interface WrapUpHostProps {
  tripId: string;
  /** The trip's status as the page reads it. */
  status: string;
  viewer: WrapUpViewer;
  direction: 'to_campus' | 'from_campus';
  /** The trip's campus, short name. */
  campus: string;
  /** Done was pressed: the route keeps this, so a failed re-read of the trip does not open the sheet again. */
  closed: boolean;
  onDone: () => void;
}

/** The sheet opens for a trip that has arrived; a cancelled or lapsed trip has no wrap-up. */
export const hasWrapUp = (status: string): boolean =>
  status === 'arrived' || status === 'completed';

export function WrapUpHost({
  tripId,
  status,
  viewer,
  direction,
  campus,
  closed,
  onDone,
}: WrapUpHostProps) {
  const { t } = useTranslation();
  const over = hasWrapUp(status);
  const { query, refetch } = useWrapUp(tripId, over ? status : null);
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
  const view = useMemo(
    () =>
      query.status === 'ready'
        ? wrapUpView(query.wrapUp, { viewer, campus, direction, now, contested, lateContested })
        : null,
    [query, viewer, campus, direction, now, contested, lateContested],
  );
  const [refusal, setRefusal] = useState<ErrorText | null>(null);
  const contest = useOpenContest();
  // The sheet is as tall as its content up to the screen, so the contest scrolls inside a bound: without one the
  // tail (Send, Close) is clipped on a small phone or at a large text size, and this sheet has no other way out.
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const contestMaxHeight = window.height - insets.top - insets.bottom - 2 * tokens.layout.gutter;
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
  // Android's back button leaves the contest for the result (the sheet itself ignores it); the most recent listener
  // runs first, so this one answers before MandatorySheet's.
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
    <MandatorySheet visible={!closed} onOpen={focusTitle} testID="wrapup.sheet">
      {contesting === null ? (
        <WrapUpSheet
          view={view}
          query={query}
          fallbackTitle={t(direction === 'to_campus' ? TITLE_TO : TITLE_FROM, { campus })}
          onRetry={refetch}
          onDone={onDone}
          viewer={viewer}
          onContest={onContest}
          titleRef={title}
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
