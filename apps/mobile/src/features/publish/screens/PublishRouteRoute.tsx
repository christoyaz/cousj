// M16 wired (05 M16; B28 part 2b): what `(app)/publish/index.tsx?campus=<campus_id>` shows. The campus of the
// link is taken once, when the active campuses hold it (05 M16: "prefilled with the last campus from Home");
// the point row opens M17 with the purpose, the direction and the campus (05 M17 Route), and the point M17
// hands back (lib/pin-result.ts) is taken each time this page is shown again. The drive time is the draft's
// quote; Next goes to M19. A campus list that cannot be read is a snackbar with Try again, and
// the campus page says so with Try again and Get help. The picker lists the
// member's recent campuses first (get_my_recent_campuses, as M22 does); a failed read leaves them out.
import { getMyRecentCampuses } from '@cousj/api-client';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText, type AppError } from '../../../lib/errors';
import { takePinResult, type PinPurpose } from '../../../lib/pin-result';
import { getSupabase } from '../../../lib/supabase';
import { PageSnackbar } from '../components/PageSnackbar';
import { DEFAULT_PUBLISH_RULES } from '../publish-server';
import { usePublishDraft } from '../PublishDraftProvider';
import { useClock } from '../useClock';
import { PublishRouteScreen } from './PublishRouteScreen';

const REF = 'M16';

export function PublishRouteRoute() {
  const router = useRouter();
  const { t } = useTranslation();
  const { campus } = useLocalSearchParams<{ campus?: string }>();
  const { form, dispatch, campuses, retryCampuses, quote } = usePublishDraft();
  const now = useClock();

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

  const purpose: PinPurpose = form.direction === 'to_campus' ? 'departure' : 'destination';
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
  // The campus page says the failure itself; leaving it counts as having seen it.
  const [onCampusPage, setOnCampusPage] = useState(false);
  const showFailure =
    !onCampusPage &&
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
        onCampusPage={(open) => {
          setOnCampusPage(open);
          if (!open && campuses.status === 'error') setDismissed(campuses.error);
        }}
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
        usualDurationS={quote.status === 'ready' ? quote.quote.durationS : undefined}
        onPressPlace={onPressPlace}
        onBack={() => router.back()}
        onNext={() => router.push('/publish/seats')}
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
