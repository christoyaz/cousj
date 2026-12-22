// M40 over the trip day (05 M40, S0-116; B38): the wrap-up opens as a sheet once the trip has arrived (or completed),
// for the driver and for a booked passenger alike, and Done closes it. It reads get_trip_wrap_up (useWrapUp) only
// while the trip is over, and not at all before. Reopening the trip day reads it again and shows it again: the
// finished trip keeps its result. The route owns the trip and whether the sheet was closed (it outlives a failed
// trip read, which unmounts this host, and it hides the day from TalkBack while the sheet is up: the sheet's
// contract); this takes only what it needs of it.
import { tk } from '@cousj/i18n';
import { useCallback, useMemo, useRef } from 'react';
import { AccessibilityInfo, type View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MandatorySheet } from '../../../ui';
import { wrapUpView, type WrapUpViewer } from '../trip-wrap-up';
import { useWrapUp } from '../useWrapUp';
import { WrapUpSheet } from './WrapUpSheet';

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
  const view = useMemo(
    () =>
      query.status === 'ready' ? wrapUpView(query.wrapUp, { viewer, campus, direction }) : null,
    [query, viewer, campus, direction],
  );
  if (!over) return null;
  return (
    <MandatorySheet visible={!closed} onOpen={focusTitle} testID="wrapup.sheet">
      <WrapUpSheet
        view={view}
        query={query}
        fallbackTitle={t(direction === 'to_campus' ? TITLE_TO : TITLE_FROM, { campus })}
        onRetry={refetch}
        onDone={onDone}
        titleRef={title}
      />
    </MandatorySheet>
  );
}
