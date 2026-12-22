// M40 over the trip day (05 M40, S0-116; B38): the wrap-up opens as a sheet once the trip has arrived (or completed),
// for the driver and for a booked passenger alike, and Done closes it. It reads get_trip_wrap_up (useWrapUp) only
// while the trip is over, and not at all before. Reopening the trip day reads it again and shows it again: the
// finished trip keeps its result. The route owns the trip and whether the sheet was closed (it outlives a failed
// trip read, which unmounts this host, and it hides the day from TalkBack while the sheet is up: the sheet's
// contract); this takes only what it needs of it. A seat the viewer may contest (M41) opens ContestSheet in a modal
// sheet over this one; a sent contest closes it and reads the result again, so the seat shows "Under review".
import { tk } from '@cousj/i18n';
import { useCallback, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, type View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ContestReasonCode } from '@cousj/schemas';
import { errorText, type ErrorText } from '../../../lib/errors';
import { MandatorySheet, ModalSheet } from '../../../ui';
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
  const focusTitle = useCallback(() => {
    if (title.current !== null) AccessibilityInfo.sendAccessibilityEvent(title.current, 'focus');
  }, []);
  const now = useNow();
  const view = useMemo(
    () =>
      query.status === 'ready'
        ? wrapUpView(query.wrapUp, { viewer, campus, direction, now })
        : null,
    [query, viewer, campus, direction, now],
  );
  // The contest being written: the booking's id, so the offer is read from the latest view (a re-read that closes
  // the window takes the sheet away), and the last refusal, which a change of seat or a new try clears.
  const [contestId, setContestId] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<ErrorText | null>(null);
  const contest = useOpenContest();
  const offer = view?.seats.find((seat) => seat.contest?.bookingId === contestId)?.contest ?? null;
  const onContest = useCallback((chosen: ContestOffer) => {
    setRefusal(null);
    setContestId(chosen.bookingId);
  }, []);
  const closeContest = useCallback(() => {
    setContestId(null);
    setRefusal(null);
  }, []);
  const send = async (input: { reasonCode: ContestReasonCode; note: string }) => {
    if (offer === null) return;
    setRefusal(null);
    const result = await contest.open({
      bookingId: offer.bookingId,
      subject: offer.subject,
      reasonCode: input.reasonCode,
      note: input.note,
    });
    if (result === null) return;
    if (result.ok) {
      setContestId(null);
      refetch();
    } else {
      setRefusal(errorText(result.error, REF_CONTEST));
    }
  };
  if (!over) return null;
  return (
    <>
      <MandatorySheet visible={!closed} onOpen={focusTitle} testID="wrapup.sheet">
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
      </MandatorySheet>
      <ModalSheet
        visible={offer !== null}
        busy={contest.submitting}
        onDismiss={closeContest}
        testID="contest.sheet"
      >
        {offer === null ? null : (
          <ContestSheet
            subject={offer.subject}
            until={new Date(offer.until)}
            submitting={contest.submitting}
            error={refusal === null ? undefined : t(refusal.key, refusal.params)}
            onSubmit={(input) => void send(input)}
            onClose={closeContest}
          />
        )}
      </ModalSheet>
    </>
  );
}
