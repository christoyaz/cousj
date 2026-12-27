// M17 wired (05 M17; B27 part 2a): `app/(app)/pin.tsx?purpose&direction&campus`. The point under the fixed centre pin
// is checked (pin-check.ts); Confirm puts the snapped point (the pin's own when the router gave none, 04 §3.7) in
// lib/pin-result and goes back, and the point stays in memory. A link that is not whole, or a campus that is not
// an active one, is `invalid_input`.
// Part 2b-1: "Use my location" (05 §10.1, 08 L-2): the map asks for the position once, after its explainer; the
// button reads one foreground fix and the map centres on it. The route only hears how it went: the notice, and the
// `location_pin` consent on the first grant. A withdrawn consent is never given again by use: the map asks for
// nothing, and the button opens a sheet that asks in words first; an unreadable one is read again at the press
// (lib/pin-consent). The position is never stored, logged or sent: only the point the member
// then confirms is checked, as for any tap.
// Part 2b-2: the tip opens in full the first 3 times (pin-tip.ts); a failed check (network, limit) offers Try again;
// `returnTo`, when it is one of the app's own paths, is where Confirm goes (return-to.ts). The map opens on the
// confirmed point a caller held (pin-start.ts), else goes to the member's newest recent pin (pin-lists.ts) unless
// they moved it first, else stays on Beirut: the campuses read keeps no location. Never the device position unasked.
// Part 2c-2: the half-height sheet's two lists: the campus's Common spots and the member's Recent points
// (pin-lists.ts); a row centres the map on its point (as a tap does) and the check then runs as for any move.
import {
  getMyRecentPins,
  listPlaces,
  quotePin,
  recordConsent,
  searchPlaces,
} from '@cousj/api-client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { errorText, type AppError } from '../../../lib/errors';
import { useFeatureFlag } from '../../../lib/feature-flags';
import {
  isPinWithdrawn,
  notePinConsent,
  readPinConsent,
  readPinConsentResult,
  usePinWithdrawn,
  type PinConsent,
} from '../../../lib/pin-consent';
import { putPinResult, type PinPurpose } from '../../../lib/pin-result';
import { getSupabase } from '../../../lib/supabase';
import type { LatLng, LocateOutcome } from '../../../map';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar, ConfirmSheet } from '../../../ui';
import { useActiveCampuses } from '../../campuses';
import { isRetryable, usePinCheck, type PinCheckRequest, type PinQuoter } from '../pin-check';
import { takePinStart } from '../pin-start';
import { usePinLists, type PlacesReader, type RecentReader } from '../pin-lists';
import { usePinTip } from '../pin-tip';
import { safeReturnTo } from '../return-to';
import { PinPickerScreen, type PinCheck, type PinSpot } from './PinPickerScreen';
import type { PlaceSearcher } from './PlaceSearch';

const RECORD_TIMEOUT_MS = 10_000;
const REF = 'M17';
const INVALID: AppError = { code: 'invalid_input', params: {} };
const PURPOSES: readonly PinPurpose[] = ['departure', 'destination', 'pickup', 'dropoff', 'home'];
const DIRECTIONS = ['to_campus', 'from_campus'] as const;
/** Where the map opens: Beirut (the area the app serves); the member moves it from there. */
const START: LatLng = { lat: 33.8938, lng: 35.5018 };
/** The consent text for the pin location: a constant of the database (`private.consent_version`). */
const LOCATION_PIN_TEXT = 'location_pin@v1';

const quoter: PinQuoter = (request, signal) => quotePin(getSupabase(), request, signal);
const placesReader: PlacesReader = (campusId, signal) =>
  listPlaces(getSupabase(), campusId, signal);
const recentReader: RecentReader = (signal) => getMyRecentPins(getSupabase(), signal);
const searcher: PlaceSearcher = (query, signal) => searchPlaces(getSupabase(), query, signal);
/** About 10 m: a move of the map smaller than this is the map settling, not the member. */
const MOVED_DEG = 1e-4;

function one(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** record_consent's grant, given up after 10 s so that nothing waits on it for ever (05 §4.4). */
async function recordGrant() {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), RECORD_TIMEOUT_MS);
  try {
    return await recordConsent(getSupabase(), 'location_pin', LOCATION_PIN_TEXT, abort.signal);
  } finally {
    clearTimeout(timer);
  }
}

export function PinPickerRoute() {
  const router = useRouter();
  const { t } = useTranslation();
  const params = useLocalSearchParams<{
    purpose?: string | string[];
    direction?: string | string[];
    campus?: string | string[];
    returnTo?: string | string[];
  }>();
  const { query: campuses, retry: retryCampuses } = useActiveCampuses();
  const purpose = PURPOSES.find((p) => p === one(params.purpose));
  // The held point is taken once, when the picker first draws.
  const [held] = useState<LatLng | null>(() =>
    purpose === undefined ? null : takePinStart(purpose),
  );
  const start = held ?? START;
  const [pin, setPin] = useState<LatLng>(start);
  // With no held point, the newest recent pin is the start: the map goes there unless the member moved it first.
  const [moved, setMoved] = useState(false);
  // A row of a list sends the map to its point (a newer seq each press); the first seq is the start point's.
  const [jump, setJump] = useState<(LatLng & { seq: number }) | null>(null);
  const { tip, dismiss, reopen } = usePinTip(purpose ?? 'departure');
  const [attempt, setAttempt] = useState(0);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<'approximate' | 'off' | 'servicesOff' | null>(null);

  const theme = useAppTheme();
  // B94: the search bar shows only once features.place_search has read on.
  const { state: placeSearch } = useFeatureFlag('place_search');
  // `regranted`: allowed, found out at a press; the map's own ask at open stays off so nothing is asked twice.
  const [consent, setConsent] = useState<PinConsent | 'loading' | 'regranted'>('loading');
  const [asking, setAsking] = useState<'open' | 'busy' | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  // A withdrawal learned while this screen is open (05 §10.1).
  const withdrawn = usePinWithdrawn();
  // Answers the press that opened the sheet.
  const answer = useRef<(yes: boolean) => void>(() => undefined);
  useEffect(() => {
    let live = true;
    void readPinConsent().then((read) => {
      if (live) setConsent((now) => (now === 'loading' ? read : now));
    });
    return () => {
      live = false;
    };
  }, []);

  const direction = DIRECTIONS.find((d) => d === one(params.direction));
  const campusId = one(params.campus);
  const linked = purpose !== undefined && direction !== undefined && campusId !== undefined;
  const campus =
    campuses.status === 'ready' ? campuses.campuses.find(({ id }) => id === campusId) : undefined;

  // The lists: the places of the campus once it is an active one, and the recent pins for any valid link.
  const lists = usePinLists(placesReader, recentReader, campus?.id ?? null, purpose !== undefined);
  const newest = held === null ? lists.recent[0] : undefined;
  const focus =
    jump ??
    (newest !== undefined && !moved
      ? { lat: newest.point.lat, lng: newest.point.lng, seq: 1 }
      : undefined);
  const commonSpots = useMemo<PinSpot[]>(
    () => lists.places.map(({ id, name, point }) => ({ key: id, title: name, point })),
    [lists.places],
  );
  const recentSpots = useMemo<PinSpot[]>(
    () => lists.recent.map(({ label, point }, i) => ({ key: String(i), title: label, point })),
    [lists.recent],
  );

  const request = useMemo<PinCheckRequest | null>(
    () =>
      purpose === undefined || direction === undefined || campus === undefined
        ? null
        : {
            campusId: campus.id,
            direction,
            // The server knows no home purpose: the point is checked as a pickup to the campus.
            purpose: purpose === 'home' ? 'pickup' : purpose,
            point: pin,
          },
    [campus, direction, purpose, pin],
  );
  const state = usePinCheck(quoter, request, attempt);

  const failure: AppError | null = !linked
    ? INVALID
    : campuses.status === 'error'
      ? campuses.error
      : campuses.status === 'ready' && campus === undefined
        ? INVALID
        : state.status === 'error'
          ? state.error
          : null;
  const { key, params: values } = errorText(failure ?? INVALID, REF);
  const retryable = failure !== null && isRetryable(failure);
  const check: PinCheck =
    failure !== null
      ? { status: 'error', message: t(key, values), retryable }
      : state.status !== 'ready'
        ? { status: 'checking' }
        : {
            status: 'ready',
            label: state.quote.label,
            driveS: state.quote.driveS,
            snapM: state.quote.snapM ?? 0,
          };

  const onConfirm = () => {
    if (purpose === undefined || failure !== null || state.status !== 'ready') return;
    const at = state.quote.snapped ?? state.point;
    putPinResult(purpose, {
      lat: at.lat,
      lng: at.lng,
      label: state.quote.label,
      driveToCampusS: state.quote.driveS,
    });
    const to = safeReturnTo(one(params.returnTo));
    if (to === null) router.back();
    else router.dismissTo(to);
  };

  // The consent (05 §10.1: granted, then record_consent) is recorded once the member has a grant and has not
  // yet been recorded on this screen: at the grant, and at any later use when that call failed (offline, rate
  // limit) or when the permission was given in the OS settings. The server ignores a repeated grant.
  const recording = useRef<'no' | 'busy' | 'done'>('no');
  const recordConsentOnce = () => {
    if (isPinWithdrawn() || recording.current !== 'no') return;
    recording.current = 'busy';
    recordGrant()
      .then((result) => {
        recording.current = result.error === null ? 'done' : 'no';
      })
      .catch(() => {
        recording.current = 'no';
      });
  };
  const refuse = (error: AppError) => {
    const { key: line, params: fill } = errorText(error, REF);
    setRefusal(t(line, fill));
  };
  const settle = (yes: boolean) => {
    setAsking(null);
    if (!yes) setLocating(false);
    answer.current(yes);
  };
  // The consent is read again first: it may have changed, or not have been read at all.
  const askAgain = async (): Promise<boolean> => {
    const read = await readPinConsentResult();
    if (read.state === 'allowed') {
      // The map's own ask at open may already be up: it stays.
      setConsent((now) => (now === 'allowed' ? now : 'regranted'));
      return true;
    }
    setConsent(read.state);
    if (read.state === 'unknown') {
      setLocating(false);
      refuse(read.error);
      return false;
    }
    return new Promise((resolve) => {
      answer.current = resolve;
      setAsking('open');
    });
  };
  // The member agrees in words: the grant is recorded first, and only a recorded one reads the position.
  const onAgree = () => {
    if (asking !== 'open') return;
    setAsking('busy');
    void recordGrant()
      .catch(() => ({ error: { code: 'unknown', params: {} } satisfies AppError }))
      .then((result) => {
        if (result.error === null) {
          recording.current = 'done';
          notePinConsent('allowed');
          setConsent('regranted');
        } else refuse(result.error);
        settle(result.error === null);
      });
  };
  const onUseMyLocation = () => {
    setLocating(true);
    setNotice(null);
    setRefusal(null);
    // Read again at every press: the consent may have been withdrawn since the screen opened.
    return askAgain();
  };
  const onLocated = (outcome: LocateOutcome) => {
    setLocating(false);
    if (outcome.kind === 'declined') return;
    if (outcome.kind === 'found') recordConsentOnce();
    setNotice(
      outcome.kind === 'found' ? (outcome.approximate ? 'approximate' : null) : outcome.kind,
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <View
        style={{ flex: 1 }}
        accessibilityElementsHidden={asking !== null}
        importantForAccessibility={asking !== null ? 'no-hide-descendants' : 'auto'}
      >
        <PinPickerScreen
          purpose={purpose ?? 'departure'}
          direction={direction ?? 'to_campus'}
          campusName={campus?.short_name ?? ''}
          center={start}
          check={check}
          tip={tip}
          onDismissTip={dismiss}
          onOpenTip={reopen}
          askLocation={consent === 'allowed' && !withdrawn}
          hidePosition={withdrawn}
          onLocationGranted={recordConsentOnce}
          locating={locating}
          locationNotice={notice}
          onUseMyLocation={onUseMyLocation}
          onLocated={onLocated}
          onRetry={campuses.status === 'error' ? retryCampuses : () => setAttempt((n) => n + 1)}
          onOpenSettings={() => void Linking.openSettings()}
          onCloseNotice={() => setNotice(null)}
          commonSpots={commonSpots}
          recent={recentSpots}
          search={placeSearch === 'on' ? searcher : undefined}
          onPickSpot={(point) => {
            setMoved(true);
            setJump((from) => ({ lat: point.lat, lng: point.lng, seq: (from?.seq ?? 1) + 1 }));
          }}
          focus={focus}
          onCenterChange={(next) => {
            if (
              Math.abs(next.lat - start.lat) > MOVED_DEG ||
              Math.abs(next.lng - start.lng) > MOVED_DEG
            ) {
              setMoved(true);
            }
            setPin(next);
          }}
          onConfirm={onConfirm}
          onBack={() => router.back()}
        />
      </View>
      <ConfirmSheet
        visible={asking !== null}
        title={t('pin.consent.again.title')}
        body={t('pin.consent.again.body')}
        confirm={{
          label: t('pin.consent.again.confirm'),
          busy: asking === 'busy',
          onPress: onAgree,
        }}
        cancelLabel={t('common.notNow')}
        onCancel={() => settle(false)}
        testID="pin-consent-sheet"
      />
      {/* The snackbar sits over the page, above the sheet of tools. */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: theme.space['0'],
          start: theme.space['0'],
          end: theme.space['0'],
          bottom: theme.space['0'],
        }}
      >
        <AppSnackbar
          visible={refusal !== null}
          message={refusal ?? ''}
          onDismiss={() => setRefusal(null)}
          testID="pin-consent-refusal"
        />
      </View>
    </View>
  );
}
