// M20 wired, with M38 over it (05 M20, M21, S0-103; 08 §20.8; B28 part 2b): what `(app)/publish/review.tsx`
// shows. Publish runs publish-flow.ts with the draft's fresh quote, publish_trip for the draft and a new UUID as
// its key. live_consent_required opens M38 with the published live-location notice (read when the sheet opens):
// Share my location records that version and publishes again; a notice or a grant that fails shows in the sheet
// with Try again. driver_attestation_required opens M08 (05 M08, S0-81), and the flow waits for the next tap.
// Any other refusal is a snackbar with its sentence (05 M20 States: the field errors on M16 come later; decisions
// log); a campus closed meanwhile has its own and the campuses are read again, the page staying as it was drawn. Once published, the trip goes to the draft and M21 replaces the whole stack (review round 1).
import {
  publishSeries,
  publishTrip,
  recordConsent,
  type PublishedTrip,
  type RpcResult,
  type PriceChoice,
} from '@cousj/api-client';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { AppError } from '../../../lib/errors';
import { getSupabase } from '../../../lib/supabase';
import { TripRouteMap } from '../../../map';
import { useAppTheme } from '../../../theme/theme';
import { useFeatureFlag } from '../../../lib/feature-flags';
import { useCampusPoints } from '../../campuses';
import { costLine } from '../../cost-share';
import { useCarLine, useMyVehicles } from '../../vehicles';
import { repeatFirstDay } from '../form';
import { LiveConsentHost } from '../../live/components/LiveConsentHost';
import { PageSnackbar } from '../components/PageSnackbar';
import { isCampusClosed, isCarRefused, isShareRefused, publishErrorText } from '../publish-error';
import { usePublishFlow, type PublishFlowDeps } from '../publish-flow';
import { DEFAULT_PUBLISH_RULES, seriesInput, tripInput } from '../publish-server';
import { usePublishDraft } from '../PublishDraftProvider';
import { chosenShare, publishChoice } from '../price-choice';
import { publishRouteMap } from '../publish-map';
import { useClock } from '../useClock';
import { useDraftShare } from '../useDraftShare';
import { PublishReviewScreen } from './PublishReviewScreen';

const REF = 'M20';
/** The small map's height, in dp (05 M20: a preview above the facts, not a full page). */
const MAP_HEIGHT = 200;

// A draft that lost a part cannot be sent; M16's Next keeps this from happening.
const INCOMPLETE: RpcResult<PublishedTrip> = {
  data: null,
  error: { code: 'invalid_input', params: {}, hint: null },
};

export function PublishReviewRoute() {
  const router = useRouter();
  const { t } = useTranslation();
  const theme = useAppTheme();
  const { form, dispatch, campuses, retryCampuses, quote, fresh, unanswered, setPublished } =
    usePublishDraft();
  const campusPoints = useCampusPoints();
  // The car M19 put in the draft, which the publish sends (X1).
  const { state: myCars, retry: retryCars } = useMyVehicles();
  const carLine = useCarLine();
  const car =
    myCars.status === 'ready' ? myCars.cars.find(({ id }) => id === form.vehicleId) : undefined;
  const chosenCar = (form.vehicleId ?? null) !== null;
  const carUnread = chosenCar && (myCars.status === 'loading' || myCars.status === 'error');
  // A car deleted meanwhile, or the extra gone off: M19 chooses again. An unanswered publish still goes again.
  const carGone =
    chosenCar &&
    (myCars.status === 'off' || (myCars.status === 'ready' && car === undefined)) &&
    unanswered.read() === null;
  const now = useClock();

  const pricing = useFeatureFlag('pricing').state;
  const noCarAtAll =
    !chosenCar &&
    (myCars.status === 'off' || (myCars.status === 'ready' && myCars.cars.length === 0));
  const suggested = useDraftShare(form, quote, myCars, now);
  // The server refuses a shared cost for a rejected car, as for no car: its driver rides free.
  // The preview may be slow, fail, or be older than the rejection: a refused publish says it of the car too.
  const [refusedCar, setRefusedCar] = useState<string | null>(null);
  const barred = refusedCar !== null && refusedCar === (form.vehicleId ?? null);
  const rejected = barred || suggested?.unavailable === 'vehicle_rejected';
  const wanted = publishChoice(form.price, rejected ? 'on' : pricing, noCarAtAll || rejected);
  // Held by value, so the publish below is not rebuilt on every draw.
  const mode = wanted?.mode;
  const cap = wanted?.mode === 'lowered' ? wanted.capMinor : null;
  const choice = useMemo<PriceChoice | null>(() => {
    if (mode === 'free') return { mode };
    return mode === 'lowered' && cap !== null ? { mode, capMinor: cap } : null;
  }, [mode, cap]);

  const deps = useMemo<PublishFlowDeps>(
    () => ({
      fresh,
      price: choice,
      publish: (quoteId, clientRequestId, price, signal) => {
        const sent = { ...form, price };
        // "Every week" publishes a series: the repeat, never a one-off time (B29, 03 §4.2).
        if (form.repeat) {
          const series = seriesInput(sent, quoteId, clientRequestId);
          return series === null
            ? Promise.resolve(INCOMPLETE)
            : publishSeries(getSupabase(), series, signal);
        }
        const input = tripInput(sent, quoteId, clientRequestId);
        return input === null
          ? Promise.resolve(INCOMPLETE)
          : publishTrip(getSupabase(), input, signal);
      },
      grant: (version, signal) => recordConsent(getSupabase(), 'live_location', version, signal),
      newKey: () => randomUUID(),
      unanswered,
    }),
    [fresh, form, unanswered, choice],
  );
  const flow = usePublishFlow(deps);
  const { state, reset } = flow;

  // Next can be pressed before the cars arrive on M19: the default car is then taken here, and shown.
  const flag = useFeatureFlag('vehicles').state;
  // Never under a publish already going: the draft it sends must be the one its retry sends.
  const settled = state.step === 'idle' || state.step === 'failed';
  const noCar = !chosenCar && flag !== 'off' && unanswered.read() === null;
  const late =
    settled && noCar && myCars.status === 'ready'
      ? myCars.cars.find((c) => c.isDefault)?.id
      : undefined;
  useEffect(() => {
    if (late !== undefined) dispatch({ type: 'car', vehicleId: late });
  }, [late, dispatch]);
  const carComing = noCar && flag === 'on' && myCars.status === 'loading';

  // Each outcome leads on once, whatever else re-renders the page.
  const handled = useRef<typeof state | null>(null);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    if (state.step === 'published') {
      setPublished({ tripId: state.tripId, firstDepartureAt: state.firstDepartureAt, form });
      // M21 alone in the stack: back from it leaves the flow, never to a review that publishes again.
      if (router.canDismiss()) router.dismissAll();
      router.replace('/publish/done');
    } else if (state.step === 'attestation') {
      reset();
      router.push('/driver');
    }
  }, [state, form, reset, router, setPublished]);

  // The refusal's sentence stays while the snackbar fades out.
  const [refusal, setRefusal] = useState<AppError | null>(null);
  const failed = state.step === 'failed' ? state.error : null;
  if (failed !== null && failed !== refusal) {
    setRefusal(failed);
    if (failed.code === 'vehicle_required') setRefusedCar(form.vehicleId ?? null);
  }
  const shown = refusal === null ? null : publishErrorText(refusal, REF);
  useEffect(() => {
    if (failed !== null && isCampusClosed(failed)) retryCampuses();
  }, [failed, retryCampuses]);
  useEffect(() => {
    if (failed !== null && isShareRefused(failed)) dispatch({ type: 'price', price: null });
  }, [failed, dispatch]);
  useEffect(() => {
    if (failed !== null && isCarRefused(failed)) retryCars();
  }, [failed, retryCars]);

  const listed =
    campuses.status === 'ready'
      ? campuses.campuses.find(({ id }) => id === form.campusId)
      : undefined;
  // The row last listed: the page and its sentence stay when the campus leaves the list.
  const [heldCampus, setHeldCampus] = useState(listed);
  if (listed !== undefined && listed !== heldCampus) setHeldCampus(listed);
  const campus = listed ?? heldCampus;

  const firstDay = repeatFirstDay(form, now, DEFAULT_PUBLISH_RULES);
  // A free ride says so even where the suggestion could not be read.
  const share =
    suggested !== null
      ? chosenShare(suggested, choice)
      : (pricing === 'on' || barred) && choice?.mode === 'free'
        ? { state: 'free' as const, perSeatMinor: 0, perSeatLbp: 0 }
        : null;
  const cost =
    share === null
      ? undefined
      : costLine(
          t,
          { ...share, tripId: '', lockedMinor: null, finalMinor: null },
          { canDrop: form.seats > 1 },
        );

  // M20's small map: the quote's route, the driver's start and the campus. It frames once, when it mounts, so it
  // is keyed by the route it draws. The form cannot change on this page, so while Publish asks a new quote (an
  // expired one, or after quote_expired) the last route stays up, and the facts do not jump; it is left out
  // while the route, the campus point or a route that decodes is not known.
  const [heldRoute, setHeldRoute] = useState<string | null>(null);
  if (quote.status === 'ready' && quote.quote.route !== heldRoute) setHeldRoute(quote.quote.route);
  const route = quote.status === 'ready' ? quote.quote.route : heldRoute;
  const campusPoint =
    campusPoints.status === 'ready'
      ? campusPoints.points.find(({ id }) => id === campus?.id)
      : undefined;
  const mapData = useMemo(
    () =>
      publishRouteMap({
        direction: form.direction,
        place: form.place,
        route,
        campus:
          campusPoint === undefined ? undefined : { code: campusPoint.code, at: campusPoint.at },
      }),
    [form.direction, form.place, route, campusPoint],
  );
  if (campus === undefined) return null;
  const consentOpen = state.step === 'consent' || state.step === 'granting';
  return (
    <View style={{ flex: 1 }}>
      {/* The review is out of the screen reader's reach while the consent sheet is over it. */}
      <View
        style={{ flex: 1 }}
        accessibilityElementsHidden={consentOpen}
        importantForAccessibility={consentOpen ? 'no-hide-descendants' : 'auto'}
      >
        <PublishReviewScreen
          form={form}
          firstDay={firstDay}
          campus={campus}
          {...(car === undefined ? {} : { car: carLine(car) })}
          carUnread={carUnread || carGone || carComing}
          {...(cost === undefined ? {} : { cost })}
          {...(carGone ? { onCarGone: () => router.back() } : {})}
          {...((chosenCar || (noCar && flag === 'on')) && myCars.status === 'error'
            ? { onCarsRetry: retryCars }
            : {})}
          map={
            mapData === null || mapData.parts.length === 0 || route === null ? null : (
              <View
                style={{
                  height: MAP_HEIGHT,
                  overflow: 'hidden',
                  borderRadius: theme.radius.md,
                }}
              >
                <TripRouteMap key={route} data={mapData} />
              </View>
            )
          }
          publishing={state.step === 'publishing' || state.step === 'granting'}
          onBack={() => router.back()}
          onPublish={() => void flow.publish()}
        />
      </View>
      {consentOpen ? (
        <LiveConsentHost
          recording={state.step === 'granting'}
          grantError={state.step === 'consent' ? state.error : undefined}
          onAccept={(version) => void flow.accept(version)}
          onNotNow={flow.notNow}
        />
      ) : null}
      <PageSnackbar
        visible={state.step === 'failed'}
        message={shown === null ? '' : t(shown.key, shown.params)}
        onDismiss={reset}
        testID="publish-refusal"
      />
    </View>
  );
}
