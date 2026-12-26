// M16 wired (05 M16; B28 part 2b): what `(app)/publish/index.tsx?campus=<campus_id>` shows. The campus of the
// link is taken once, when the active campuses hold it; without one, the member's most recent active campus is
// (05 M16: "prefilled with the last campus from Home");
// the point row opens M17 with the purpose, the direction and the campus (05 M17 Route), and the point M17
// hands back (lib/pin-result.ts) is taken each time this page is shown again. The drive time is the draft's
// quote; Next goes to M19, once there is one, and a quote refused or failed says why (Try again after a fault that passes,
// a timeout or an unknown fault). A campus list that cannot be read is a snackbar with Try again, opening the list
// reads it again, and the campus page says so with Try again and Get help. The picker lists the
// member's recent campuses first (get_my_recent_campuses, as M22 does); a failed read leaves them out.
import { getMyRecentCampuses } from '@cousj/api-client';
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText, type AppError } from '../../../lib/errors';
import { takePinResult, type PinPurpose } from '../../../lib/pin-result';
import { getSupabase } from '../../../lib/supabase';
import { useHomePlace } from '../../pin';
import { PageSnackbar } from '../components/PageSnackbar';
import { isCampusClosed, publishErrorText } from '../publish-error';
import { DEFAULT_PUBLISH_RULES } from '../publish-server';
import { usePublishDraft } from '../PublishDraftProvider';
import { useClock } from '../useClock';
import { PublishRouteScreen } from './PublishRouteScreen';

const REF = 'M16';
/** The quote's faults that asking again can clear. */
const ASK_AGAIN: ReadonlySet<AppError['code']> = new Set([
  'network',
  'timeout',
  'unknown',
  'rate_limited',
  'edge_blocked',
]);

export function PublishRouteRoute() {
  const router = useRouter();
  const { t } = useTranslation();
  const { campus } = useLocalSearchParams<{ campus?: string }>();
  const { form, dispatch, campuses, retryCampuses, quote, fresh } = usePublishDraft();
  const now = useClock();
  const focused = useIsFocused();

  const [recent, setRecent] = useState<readonly string[]>();
  useEffect(() => {
    const read = new AbortController();
    void getMyRecentCampuses(getSupabase(), read.signal).then(
      (result) => {
        if (!read.signal.aborted && result.error === null) {
          setRecent(result.data.map((row) => row.campusId));
        }
      },
      () => undefined,
    );
    return () => read.abort();
  }, []);

  const linked = useRef(false);
  useEffect(() => {
    if (linked.current || campuses.status !== 'ready') return;
    linked.current = true;
    if (form.campusId === null && campuses.campuses.some(({ id }) => id === campus)) {
      dispatch({ type: 'campus', campusId: campus ?? '' });
    }
  }, [campus, campuses, form.campusId, dispatch]);

  const prefilled = useRef(false);
  useEffect(() => {
    if (prefilled.current || campuses.status !== 'ready' || recent === undefined) return;
    prefilled.current = true;
    const active = (wanted: string | undefined) =>
      campuses.campuses.some(({ id }) => id === wanted);
    const last = recent.find(active);
    if (form.campusId === null && !active(campus) && last !== undefined) {
      dispatch({ type: 'campus', campusId: last });
    }
  }, [campus, campuses, recent, form.campusId, dispatch]);

  // Before a departure is chosen nothing is asked of the server, so there is nothing to say.
  const refused = quote.status === 'error' && form.leaveAt !== null ? quote.error : null;
  useEffect(() => {
    if (refused !== null && isCampusClosed(refused)) retryCampuses();
  }, [refused, retryCampuses]);
  const why = refused === null ? null : publishErrorText(refused, REF);
  const quoteProblem =
    refused === null || why === null
      ? undefined
      : {
          text: t(why.key, why.params),
          onRetry: ASK_AGAIN.has(refused.code) ? () => void fresh({ force: true }) : undefined,
        };

  const purpose: PinPurpose = form.direction === 'to_campus' ? 'departure' : 'destination';
  // A drive to campus starts at the member's home (02 S0-124b).
  const home = useHomePlace(form.campusId, form.direction, purpose);
  useEffect(() => {
    if (home.status === 'ready') dispatch({ type: 'prefill', place: home.place });
  }, [home, dispatch]);
  useFocusEffect(
    useCallback(() => {
      // A point for the other direction (flipped while M17 was open) is dropped, never kept for later.
      takePinResult(purpose === 'departure' ? 'destination' : 'departure');
      const point = takePinResult(purpose);
      if (point !== null) {
        dispatch({ type: 'place', place: { label: point.label, lat: point.lat, lng: point.lng } });
      }
    }, [purpose, dispatch]),
  );

  // Android's Back with the campus list open closes the list, not M16 and its draft. Only while M16 is focused:
  // a page pushed over it keeps its own Back.
  const [choosingCampus, setChoosingCampus] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!choosingCampus) return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        setChoosingCampus(false);
        return true;
      });
      return () => subscription.remove();
    }, [choosingCampus]),
  );

  const onPressPlace = () => {
    if (form.campusId === null) return;
    router.push({
      pathname: '/pin',
      params: { purpose, direction: form.direction, campus: form.campusId },
    });
  };

  // The error the driver has dismissed stays hidden; a new one (after Try again) shows.
  const [dismissed, setDismissed] = useState<AppError | null>(null);
  const failure = campuses.status === 'error' ? errorText(campuses.error, REF) : null;
  // The campus page says the failure itself; leaving it (by either Back) counts as having seen it.
  if (choosingCampus && campuses.status === 'error' && campuses.error !== dismissed) {
    setDismissed(campuses.error);
  }
  const showFailure =
    !choosingCampus &&
    campuses.status === 'error' &&
    !campuses.retrying &&
    campuses.error !== dismissed;
  return (
    <View style={{ flex: 1 }}>
      <PublishRouteScreen
        form={form}
        dispatch={dispatch}
        campuses={campuses.status === 'ready' ? campuses.campuses : []}
        recentCampusIds={recent}
        campusError={
          failure === null || campuses.status !== 'error'
            ? undefined
            : {
                text: t(failure.key, failure.params),
                retrying: campuses.retrying,
                onRetry: retryCampuses,
                onHelp: () => router.push('/help'),
              }
        }
        now={now}
        rules={DEFAULT_PUBLISH_RULES}
        focused={focused}
        usualDurationS={quote.status === 'ready' ? quote.quote.durationS : undefined}
        quotePending={quote.status !== 'ready'}
        quoteProblem={quoteProblem}
        onOpenCampuses={campuses.status === 'error' ? retryCampuses : undefined}
        onPressPlace={onPressPlace}
        onBack={() => router.back()}
        onNext={() => router.push('/publish/seats')}
        choosingCampus={choosingCampus}
        onChoosingCampus={setChoosingCampus}
      />
      <PageSnackbar
        visible={showFailure}
        message={failure === null ? '' : t(failure.key, failure.params)}
        onDismiss={() => setDismissed(campuses.status === 'error' ? campuses.error : null)}
        action={{ label: t('common.tryAgain'), onPress: retryCampuses }}
        testID="publish-campuses-error"
      />
    </View>
  );
}
