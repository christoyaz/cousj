// M37 wired for one trip (05 M37 as amended by S0-114; 04 §4.4; §3.2 `(app)/trip/[tripId]/navigate.tsx`; B38): the
// Navigate hand-off. It reads the driver's stops left (useNavigationStops) and the per-device app (getNavApp).
// A saved app opens at once with the stops it can take, with no sheet: Google Maps every stop, Waze and Android's
// `geo:` link the next stop (navigate.ts). With none saved the chooser sheet is drawn over the page; a choice
// opens that app, and only once the phone has taken the link is its name saved (so an app that is not
// installed is never remembered), then the route goes back to the trip. A link the phone refuses shows the
// sentence over the chooser, whether the app was chosen now or saved before, and saves nothing. Closing the
// sheet goes back, once however many of the page's own ways out fire (close, dismiss, hand-over), and not at all
// when the router has already popped the page (the system back while a saved app was opening). Only coordinates leave the phone
// (a stop's label never goes into a link) and nothing is logged.
// CoUSJ keeps no turn-by-turn of its own. Google Maps is always asked for its app's limit of 9 waypoints (04
// §4.4.1's browser warning needs a queries entry: not built). In the e2e build the link is only recorded
// (lib/open-link.ts), for the flow day-02. No stop left, or a trip that is not the caller's,
// says so with Back; a failed read shows an error with Try again.
import { tokens } from '@cousj/design-tokens';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { openLink } from '../../../lib/open-link';
import { useAppTheme } from '../../../theme/theme';
import { EmptyState, ErrorState, ModalSheet, Skeleton } from '../../../ui';
import { geoIntentUrl, googleMapsUrl, wazeUrl, type NavStop } from '../navigate';
import { getNavApp, setNavApp, type NavApp } from '../nav-preference';
import { useNavigationStops } from '../useNavigationStops';
import { DayStatePage } from './DayStatePage';
import { NavigateSheet } from './NavigateSheet';

const REF = 'M37';

/** The link that hands `stops` (the trip's stops left, in route order) to `app`. */
function linkFor(app: NavApp, stops: readonly NavStop[]): string {
  const next = stops[0];
  if (next === undefined) throw new Error('no_stops');
  if (app === 'google_maps') return googleMapsUrl(stops, false).url;
  return app === 'waze' ? wazeUrl(next) : geoIntentUrl(next);
}

/** True once the phone took the link. */
async function handOver(app: NavApp, stops: readonly NavStop[]): Promise<boolean> {
  try {
    await openLink(linkFor(app, stops));
    return true;
  } catch {
    return false;
  }
}

export function NavigateRoute() {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const { tripId = '' } = useLocalSearchParams<{ tripId?: string }>();
  const { query, refetch } = useNavigationStops(tripId);
  // undefined until the phone's preference is read; null is "Ask each time".
  const [saved, setSaved] = useState<NavApp | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);
  const auto = useRef(false);
  // A ref, not the state: two taps before the next render must still hand over once.
  const handing = useRef(false);

  useEffect(() => {
    let live = true;
    void getNavApp().then((app) => {
      if (live) setSaved(app);
    });
    return () => {
      live = false;
    };
  }, []);

  const stops = query.status === 'ready' ? query.stops : null;
  // One way out per visit: the close button, the sheet's own dismiss, its back handler and a finished hand-over may
  // all fire, and a second `back` would pop the trip day under this page too and end on Home (24 Dec 2026).
  const left = useRef(false);
  // A page the router has already popped (the system back, a swipe) is left too: a hand-over that finishes after
  // it must not pop the trip day under it. The flag is set again on every mount, so a remount starts a new visit.
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);
  const back = useCallback(() => {
    if (left.current) return;
    left.current = true;
    router.back();
  }, [router]);

  // A saved app opens once, as soon as the stops and the preference are both known.
  useEffect(() => {
    if (stops === null || saved === undefined || saved === null || auto.current) return;
    auto.current = true;
    void handOver(saved, stops).then((opened) => {
      if (opened) back();
      else setFailed(true);
    });
  }, [stops, saved, back]);

  const choose = (app: NavApp) => {
    if (stops === null || handing.current) return;
    handing.current = true;
    setOpening(true);
    setFailed(false);
    void handOver(app, stops).then(async (opened) => {
      if (!opened) {
        handing.current = false;
        setOpening(false);
        setFailed(true);
        return;
      }
      // A storage failure only means the sheet asks again next time.
      await setNavApp(app).catch(() => undefined);
      back();
    });
  };

  const page = { flex: 1, backgroundColor: theme.colors.surface } as const;
  // A saved app is read in a blink; only the stops' read takes long enough for the placeholder (05 §4.1 S-LOAD).
  if (query.status === 'loading' || saved === undefined) {
    return (
      <DayStatePage onBack={back} testID="tripday.navigate.loading">
        {query.status === 'loading' ? (
          <Skeleton
            screen={t('tripday.navigate.loading.screen')}
            rows={2}
            testID="tripday.navigate.loading"
          />
        ) : null}
      </DayStatePage>
    );
  }
  if (query.status === 'error') {
    const failure = errorText(query.error, REF);
    return (
      <DayStatePage onBack={back} testID="tripday.navigate.error">
        <ErrorState
          text={t(failure.key, failure.params)}
          onRetry={refetch}
          onHelp={() => router.push('/help')}
          retrying={query.retrying}
          testID="tripday.navigate.error"
        />
      </DayStatePage>
    );
  }
  if (stops === null) {
    return (
      <View style={[page, { justifyContent: 'center', paddingHorizontal: tokens.layout.gutter }]}>
        <EmptyState
          icon="status.info"
          text={t('tripday.navigate.none')}
          primary={{ label: t('common.back'), onPress: back }}
          testID="tripday.navigate.none"
        />
      </View>
    );
  }
  // While a saved app is being opened nothing is drawn here; the chooser only when none is saved or it failed.
  // The sheet stays up while an app is being opened (busy): hiding it then and showing it again on a refusal let the
  // library's late report of the first close go back and swallow the sentence.
  const asking = saved === null || failed || opening;
  // No paint of its own on Android, where the route is a transparent modal over the trip day (app/_layout.tsx);
  // on iOS it is a plain page.
  return (
    <View style={Platform.OS === 'android' ? { flex: 1 } : page} testID="tripday.navigate.page">
      <ModalSheet visible={asking} busy={opening} onDismiss={back} testID="tripday.navigate.sheet">
        <NavigateSheet
          stopsLeft={stops.length}
          googleCovers={googleMapsUrl(stops, false).covers}
          android={Platform.OS === 'android'}
          failed={failed}
          busy={opening}
          onChoose={choose}
          onClose={back}
        />
      </ModalSheet>
    </View>
  );
}
