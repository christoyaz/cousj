// M23, the search results (05 M23, S0-58, S0-63 … S0-66, S0-94; the S6-Results board): the three-height results
// sheet (§4.9), without the map, which the route draws behind it. Peek: the heading and the best match's driver row;
// the cards are the half and full content, a virtualised list under the pinned bar; with several rows
// it opens at half so the ranked list is seen on arrival, otherwise at peek. With results: the heading "3 drivers going to CST Mar Roukoz" (or
// "leaving"), then each result as the TripCard in its outlined box, in the order the server ranked them
// (detour, then time fit): never re-sorted here, and no ranking line (H2). A card opens the trip (M26) with
// its trip id; its driver row is a second target that opens the person card (M35) with the driver's id and
// the trip's. With no result: the EmptyState line naming the asked window and the campus ("No driver matches
// yet for 07:30 – 08:30 to CST Mar Roukoz."), read with "between". A failed search: the ErrorState with the
// mapped message and Try again. While it runs, the loading rows (Skeleton). Post my request (M24) is in the bar in
// every state once B32 gives it; until then the bar is not drawn. Fed by props; the
// times are the read model's instants, formatted by lib/time.ts and TripCard.
// Not built here, waiting (decisions log, Sat 28 Nov 2026): the "Might be tight for the driver's promise" chip (a TripCard slot); the bar's icon; X7's "Alert me about new matches" (off). The empty tile holds
// the find glyph: the board's car-off glyph has no icon name.
import { tokens } from '@cousj/design-tokens';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { formatTime, formatTimeRange } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import {
  ActionBar,
  AppText,
  EmptyState,
  ErrorState,
  Skeleton,
  TripCard,
  type TripDirection,
  type AvatarPhoto,
} from '../../../ui';
import { useAnnounce } from '../../../ui/useAnnounce';
import { AppBottomSheet, SheetFlatList } from '../../../ui/AppBottomSheet';
import { OfflineNotice } from '../../connection';

/** One ranked row of `search-trips` (05 M23 Reads), as the screen reads it. */
export interface SearchResult {
  tripId: string;
  /** The driver's full name and `verified` (a boolean only, S0-35); search_trips sends no driver id. */
  driver: { name: string; verified: boolean; photo?: AvatarPhoto | null };
  seatsLeft: number;
  /** The server's cost share, as words; none while cost sharing is off. */
  cost?: string;
  /** To a campus the pickup ETA and the promise; from a campus the departure. */
  times:
    | { direction: 'to_campus'; pickupEtaAt: Date; latestArrivalAt: Date }
    | { direction: 'from_campus'; departsAt: Date };
}

export type SearchResultsState =
  | { status: 'loading' }
  | {
      status: 'ready';
      results: readonly SearchResult[];
      /** The server could not refine: its order rests on estimated detours (04 §2.9). */
      estimated?: boolean;
    }
  | {
      status: 'error';
      /** The mapped message (05 §4.4), already translated. */
      message: string;
      retrying?: boolean;
    };

export interface SearchResultsScreenProps {
  /** The searched campus, from the campuses table. */
  campus: { shortName: string; code: string };
  direction: TripDirection;
  /** The asked window the server searched (`match.time_window_min` each side of the time). */
  timeWindow: { from: Date; to: Date };
  state: SearchResultsState;
  /** Opens the trip (M26) in prospect mode. */
  onOpenTrip: (tripId: string) => void;
  /** Opens the person card (M35) of the trip's driver, by the trip (no driver id before a request). */
  onOpenDriver: (tripId: string) => void;
  /** Opens Post my request (M24, B32); without it the bar is not drawn. */
  onPostRequest?: () => void;
  /** "Alert me about new matches" (B91), under Post my request; not drawn while saved rides are off. */
  onAlertMe?: () => void;
  alerting?: boolean;
  /** The height the sheet rests at, in dp, each time it changes: the route gives it to the map (§4.9). */
  onSheetHeight?: (height: number) => void;
  onRetry: () => void;
  /** Get help under the error: opens the help screen (M67). */
  onHelp: () => void;
}

export function SearchResultsScreen({
  campus,
  direction,
  timeWindow,
  state,
  onOpenTrip,
  onOpenDriver,
  onPostRequest,
  onAlertMe,
  alerting = false,
  onSheetHeight,
  onRetry,
  onHelp,
}: SearchResultsScreenProps) {
  const theme = useAppTheme();
  const { bottom } = useSafeAreaInsets();
  const { t } = useTranslation();
  const toCampus = direction === 'to_campus';
  // Shown as lib/time.ts's one range (never broken after the dash), read as "between … and …".
  const shown = {
    range: formatTimeRange(timeWindow.from, timeWindow.to),
    campus: campus.shortName,
  };
  const between = {
    from: formatTime(timeWindow.from),
    to: formatTime(timeWindow.to),
    campus: campus.shortName,
  };

  const count = state.status === 'ready' ? state.results.length : null;
  // Said on iPhone when the answer arrives (07 §9.2); Android reads the live heading and the live empty line.
  useAnnounce(
    count === null
      ? null
      : count === 0
        ? toCampus
          ? t('find.results.empty.to.a11y', between)
          : t('find.results.empty.from.a11y', between)
        : toCampus
          ? t('find.results.title.to', { count, campus: campus.shortName })
          : t('find.results.title.from', { count, campus: campus.shortName }),
  );

  let body: ReactNode;
  if (state.status === 'loading') {
    body = (
      <Skeleton
        screen={
          toCampus ? t('find.results.loading.to', shown) : t('find.results.loading.from', shown)
        }
        rows={1}
        layout={toCampus ? 'tripCard' : 'tripCardLeaves'}
        testID="results.loading"
      />
    );
  } else if (state.status === 'error') {
    body = (
      <ErrorState
        text={state.message}
        onRetry={onRetry}
        onHelp={onHelp}
        retrying={state.retrying}
      />
    );
  } else if (state.results.length === 0) {
    body = (
      <EmptyState
        icon="action.find"
        text={toCampus ? t('find.results.empty.to', shown) : t('find.results.empty.from', shown)}
        textA11y={
          toCampus
            ? t('find.results.empty.to.a11y', between)
            : t('find.results.empty.from.a11y', between)
        }
        announce
        testID="results.empty"
      />
    );
  }

  const results = state.status === 'ready' ? state.results : [];
  const [best] = results;
  const card = (result: SearchResult, rank: number, rowOnly = false) => (
    <TripCard
      campus={campus}
      driver={result.driver}
      seatsLeft={result.seatsLeft}
      cost={result.cost}
      {...result.times}
      onPress={() => onOpenTrip(result.tripId)}
      onDriverPress={() => onOpenDriver(result.tripId)}
      rowOnly={rowOnly}
      testID={rowOnly ? 'results.peek' : `results.row.${rank}`}
    />
  );
  const edge = tokens.layout.gutter;
  const heading = (
    <AppText
      role="cardTitle"
      accessibilityRole="header"
      accessibilityLiveRegion="polite"
      style={{ color: theme.colors.onSurface }}
    >
      {toCampus
        ? t('find.results.title.to', { count: results.length, campus: campus.shortName })
        : t('find.results.title.from', { count: results.length, campus: campus.shortName })}
    </AppText>
  );
  // The height it opens at; the sheet says when it moves. At peek the best match is its driver row only, and
  // its card leaves the list, so no driver is read twice.
  const opensAt = results.length > 1 ? 1 : 0;
  const [sheetAt, setSheetAt] = useState<number>(opensAt);
  const atPeek = sheetAt === 0;
  // The peek: the heading and the best match's driver row, or the one state the search is in.
  const peek = (
    <View
      testID={best === undefined ? undefined : 'results.list'}
      style={{ paddingHorizontal: edge, paddingBottom: theme.space['3'], gap: theme.space['3'] }}
    >
      <OfflineNotice loaded={state.status === 'ready'} />
      {best !== undefined ? (
        <>
          {heading}
          {state.status === 'ready' && state.estimated === true ? (
            <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
              {t('find.results.detourEstimated')}
            </AppText>
          ) : null}
        </>
      ) : (
        body
      )}
    </View>
  );
  return (
    <AppBottomSheet
      // A new sheet when the answer arrives: it opens at its height, which is read once.
      key={results.length > 1 ? 'half' : 'peek'}
      name={t('sheet.name.results.a11y')}
      testID="results.sheet"
      initialIndex={opensAt}
      scrolls={false}
      onIndexChange={(index, height) => {
        setSheetAt(index);
        onSheetHeight?.(height);
      }}
      peek={peek}
      peekOnly={
        best === undefined
          ? undefined
          : { node: card(best, 0, true), height: theme.size.touchMin + 2 * theme.space['2'] }
      }
      bar={
        onPostRequest === undefined ? (
          // No action yet: the sheet still clears the bottom inset, as over a bar.
          <View testID="results.sheet-bar-inset" style={{ height: bottom + theme.space['4'] }} />
        ) : (
          <ActionBar
            primary={{
              label: t('find.results.postRequest'),
              onPress: onPostRequest,
              icon: 'post',
            }}
            text={
              onAlertMe === undefined
                ? undefined
                : { label: t('find.alert.action'), onPress: onAlertMe, loading: alerting }
            }
            testID="results.action"
          />
        )
      }
    >
      {/* 05 §16: a virtualised list keyed by the trip id; at peek the best match is the driver row above it. */}
      <SheetFlatList
        data={results.slice(atPeek ? 1 : 0)}
        keyExtractor={(result) => result.tripId}
        contentContainerStyle={{ paddingHorizontal: edge, gap: theme.space['3'] }}
        renderItem={({ item, index }) => card(item, index + (atPeek ? 1 : 0))}
        testID="results.more"
      />
    </AppBottomSheet>
  );
}
