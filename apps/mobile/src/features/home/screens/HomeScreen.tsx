// M11 Home (05 §3.3, M11; S0-31, S0-84 to S0-88; B25 the shell, B30 the card and its read): no top bar and no
// title. The "Where to?" card sits at the bottom, attached above the tab bar. On top of its field: the attention
// line when something waits (S0-87), then the next ride within 7 days (S0-86), both from get_home; while it loads,
// or if it fails, the card at rest, which needs no read. Where to? opens M22 ('/find'), Offer a ride the publish
// flow ('/publish', which sends a member who has not attested to M08 itself). The bell sits at the top end and
// opens the inbox (M43); it reads again when Home regains focus. The map behind the card shows every active campus
// (B14b, JD2 part 2): a tap on a pin opens M22 with that campus chosen ('/find?campus='); it is left out while the
// points are read and the camera's reads answer (at most 2 s). The camera opens on the member's area with the nearest
// campus where a recent pin or an earlier location grant gives one (04 §4.5 rules 1 and 2, home-focus.ts), else on
// every campus. No zoom buttons (issue 1418 H1: the bell covered them; "Where to?" lists the campuses). Where the points cannot be read, or
// the map's style fails, the map's place is the plain "Map unavailable" with the card working over it (S0-88).
// Notes as built: the map shows no loading state of its own, the next ride's skeleton, offline strip and trip-day line come with S0-88's states and B38. Right after
// the first run, Home opens with "How CoUSJ works" up (05 M11 S0-88; B24): Got it alone closes it, the screen
// behind is hidden from the screen reader while it is up, and focus moves to its title once it is open
// (a11y-annotations P9).
import { useIsFocused, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePinWithdrawn } from '../../../lib/pin-consent';
import { CampusesMap } from '../../../map';
import { useAppTheme } from '../../../theme/theme';
import { useConnection } from '../../../lib/connection';
import { ErrorState, MandatorySheet, MapUnavailable, WhereToCard } from '../../../ui';
import { hiddenFromAccessibility } from '../../../ui/state';
import { useAnnounce } from '../../../ui/useAnnounce';
import { AttentionLine, type AttentionKind } from '../components/AttentionLine';
import { useCampusPoints } from '../../campuses';
import { HomeBell } from '../components/HomeBell';
import { HowItWorksSheet } from '../components/HowItWorksSheet';
import { NextRide } from '../components/NextRide';
import { useHomeFocus } from '../home-focus';
import { useHome, useHomeBell } from '../home-queries';
import { useNextPickupAt } from '../useNextPickupAt';
import { useClockSince } from '../useClockSince';
import { useAboutYouRequired } from '../about-you-required';
import { useHowItWorksIntro } from '../how-it-works-intro';
import { OfflineNotice } from '../../connection';
import { OfflineCardEntry } from '../../offline-card';
// From its own file, not the ratings index.
import { usePendingRatings } from '../../ratings/usePendingRatings';

const ATTENTION_HREF = {
  requests: '/requests',
  invites: '/requests',
  tripChanges: '/trips',
} as const satisfies Record<Exclude<AttentionKind, 'ratings'>, string>;

// Where the card and the bell cover the map: the camera frames the campuses in the part left free (an estimate; the
// credit line follows the card's measured height). The camera's ViewPadding is physical, not a style: equal on both
// sides, so no right-to-left flip is lost.
// eslint-disable-next-line no-restricted-syntax
const MAP_PADDING = { top: 96, bottom: 320, left: 48, right: 48 } as const;

export interface HomeScreenProps {
  /** The clock, for "Today" and "Tomorrow"; the current time when left out. */
  now?: Date;
}

export function HomeScreen({ now: fixed }: HomeScreenProps = {}) {
  const theme = useAppTheme();
  // Under the bell (8 dp from the top, 48 dp high, at the same 16 dp edge), so it never covers the compass. No
  // status-bar inset here: the Android map adds it itself when it reaches the screen's top (under the environment
  // ribbon it does not, and the page has none). MapLibre's ornament position is physical, as the camera's padding is.
  // eslint-disable-next-line no-restricted-syntax
  const compassPosition = { top: theme.space['2'] * 2 + theme.size.touchMin, right: 16 };
  const { t } = useTranslation();
  const router = useRouter();
  useAboutYouRequired();
  const query = useHome();
  const bell = useHomeBell();
  const { offline } = useConnection();
  const points = useCampusPoints();
  const [cardHeight, setCardHeight] = useState(0);
  // A tall card (large text) stops under the bell, with the map's credit between them; taller, it scrolls.
  const [pageHeight, setPageHeight] = useState(0);
  const { top } = useSafeAreaInsets();
  const cardRoom =
    pageHeight -
    top -
    (theme.space['2'] * 2 + theme.size.touchMin) -
    (theme.space['6'] + theme.space['2']);
  const [styleFailed, setStyleFailed] = useState(false);
  const pinWithdrawn = usePinWithdrawn();
  const focus = useHomeFocus(points.status === 'ready' ? points.points : null);
  const intro = useHowItWorksIntro();
  const title = useRef<View>(null);
  const focusTitle = useCallback(() => {
    if (title.current !== null) AccessibilityInfo.sendAccessibilityEvent(title.current, 'focus');
  }, []);
  const home = query.status === 'ready' ? query.home : null;
  // The rides still to rate (M48), read again with each read of Home; the list is empty while features.ratings is off.
  const pending = usePendingRatings(
    home !== null,
    query.status === 'ready' ? String(query.readAt.getTime()) : '',
  ).query;
  const toRate = pending.status === 'ready' ? pending.rides : [];
  // Offline, the offline strip says why; this strip is for a refresh that failed with the network there.
  const stale = query.status === 'ready' && !offline ? query.refresh : undefined;
  const now = fixed ?? (query.status === 'ready' ? query.readAt : new Date());
  const next = home?.next ?? null;
  const clock = useClockSince(now);
  const livePickupAt = useNextPickupAt(next, clock);
  // The map is drawn once the campus points are read; where they cannot be (or there is no campus), its place is
  // "Map unavailable". While they are read, nothing is drawn.
  const drawn = points.status === 'ready' && points.points.length > 0;
  // The map and its controls wait for the card's first measure: the credit line sits 8 dp above the card, so with
  // no height yet it would be drawn over the card for one frame.
  const measured = cardHeight > 0;
  const missing =
    points.status === 'error' || (points.status === 'ready' && points.points.length === 0);
  const noMap = missing || (drawn && styleFailed);
  // iOS has no live region: the line that takes the map's place is said once Home is in front and uncovered
  const focused = useIsFocused();
  useAnnounce(noMap && focused && !intro.visible ? t('map.unavailable') : null);
  return (
    <View style={{ flex: 1 }}>
      <View
        testID="home-page"
        onLayout={(event) => setPageHeight(event.nativeEvent.layout.height)}
        {...(intro.visible ? hiddenFromAccessibility : {})}
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: theme.colors.background }}
      >
        {drawn && measured && focus.status === 'ready' ? (
          <CampusesMap
            campuses={points.points}
            focus={focus.focus}
            showPosition={focus.position && !pinWithdrawn}
            padding={MAP_PADDING}
            attributionBottom={cardHeight + theme.space['2']}
            compassPosition={compassPosition}
            onLoadState={(state) => setStyleFailed(state === 'failed')}
            onSelect={(campus) => router.push({ pathname: '/find', params: { campus } })}
          />
        ) : null}
        {noMap ? <MapUnavailable bottomInset={cardHeight} /> : null}
        <HomeBell count={bell} onOpen={() => router.push('/notifications')} />
        <View
          testID="home.cardFrame"
          onLayout={(event) => setCardHeight(event.nativeEvent.layout.height)}
        >
          <WhereToCard
            {...(cardRoom >= theme.size.touchMin * 4 ? { maxHeight: cardRoom } : {})}
            onWhereTo={() => router.push('/find')}
            onOffer={() => router.push('/publish')}
          >
            <OfflineNotice line={false} loaded={home !== null} />
            <OfflineCardEntry />
            {stale === undefined ? null : (
              <ErrorState
                loaded
                line={false}
                onRetry={stale.retry}
                retrying={stale.retrying}
                testID="home.refresh"
              />
            )}
            {home === null ? null : (
              <AttentionLine
                attention={home.attention}
                toRate={toRate.length}
                onOpen={(kind) => {
                  if (kind !== 'ratings') router.push(ATTENTION_HREF[kind]);
                  else if (toRate[0] !== undefined) router.push(`/rate/${toRate[0].bookingId}`);
                }}
              />
            )}
            {next === null ? null : (
              <NextRide
                next={next}
                now={now}
                clock={clock}
                livePickupAt={livePickupAt}
                onOpen={() =>
                  router.push({ pathname: '/trip/[tripId]', params: { tripId: next.tripId } })
                }
                onDriver={() =>
                  router.push({
                    pathname: '/trip/[tripId]',
                    params: { tripId: next.tripId, show: 'driver' },
                  })
                }
                onOpenDay={() =>
                  router.push({ pathname: '/trip/[tripId]/day', params: { tripId: next.tripId } })
                }
              />
            )}
          </WhereToCard>
        </View>
      </View>
      <MandatorySheet visible={intro.visible} onOpen={focusTitle} testID="home.howItWorks.sheet">
        <HowItWorksSheet onGotIt={intro.gotIt} titleRef={title} />
      </MandatorySheet>
    </View>
  );
}
