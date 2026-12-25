// M59's route (05 §3.2 `(account)/privacy/consents`; B43): reads list_my_consents (queries.ts) and gives the pure
// ConsentsScreen its state. The charter and the notice open M66 (`/legal/charter`, `/legal/privacy_notice`);
// the settings rows open the phone's settings for the app. A withdrawal sends record_consent at the version the
// grant named (03 §4.1), then reads the list again; a refused one leaves the list as it was and says why in a
// snackbar (05 §4.4's mapped line). A suspended or banned member reaches the page too (05 §3.1).
import type { Consent } from '@cousj/api-client';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../../lib/errors';
import { notePinConsent } from '../../../lib/pin-consent';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar } from '../../../ui';
import { useMyConsents, withdraw } from '../queries';
import { ConsentsScreen, type ConsentDestination, type ConsentsState } from './ConsentsScreen';
import { usePrivacyBack } from './PrivacyCentreRoute';

/** The reference errors.unknown shows: this screen's id, until a request id exists (05 §4.4). */
const REF = 'M59';

export function ConsentsRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const onBack = usePrivacyBack();
  const { query, stale, retrying, reload, markWithdrawn } = useMyConsents();
  const [busy, setBusy] = useState<Consent['purpose'] | null>(null);
  // The guard is a ref, set before the call: two presses before the next render send one withdrawal.
  const running = useRef(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  // Each list read tells the app, so a withdrawal made elsewhere or with a lost answer reaches Home too.
  useEffect(() => {
    if (query.status !== 'ready') return;
    const pins = query.consents.find((c) => c.purpose === 'location_pin');
    if (pins !== undefined) notePinConsent(pins.state === 'withdrawn' ? 'withdrawn' : 'allowed');
  }, [query]);

  let state: ConsentsState;
  if (query.status === 'ready') state = { status: 'ready', consents: query.consents, stale };
  else if (query.status === 'loading') state = { status: 'loading' };
  else {
    const { key, params } = errorText(query.error, REF);
    state = { status: 'error', text: t(key, params) };
  }

  const onOpen = (destination: ConsentDestination) => {
    if (destination === 'settings') Linking.openSettings().catch(() => undefined);
    else router.push(`/legal/${destination}`);
  };

  const onWithdraw = (consent: Consent) => {
    if (running.current || consent.version === null) return;
    // Only these two are withdrawn here; the charter and the notice are read, notifications are the phone's.
    if (consent.purpose !== 'location_pin' && consent.purpose !== 'live_location') return;
    running.current = true;
    setBusy(consent.purpose);
    const { purpose } = consent;
    void withdraw(purpose, consent.version).then((result) => {
      running.current = false;
      setBusy(null);
      if (result.error === null) {
        markWithdrawn(purpose);
        // The screens behind drop the position at once (lib/pin-consent).
        if (consent.purpose === 'location_pin') notePinConsent('withdrawn');
      } else {
        const { key, params } = errorText(result.error, REF);
        setRefusal(t(key, params));
      }
      // Also after an error: the server may have withdrawn and only the answer was lost. A read that fails leaves
      // the list on screen, under the "Couldn't refresh." strip (05 §4.1).
      reload(true);
    });
  };

  return (
    <View style={{ flex: 1 }}>
      <ConsentsScreen
        state={state}
        busy={busy}
        retrying={retrying}
        onOpen={onOpen}
        onWithdraw={onWithdraw}
        onBack={onBack}
        onRetry={() => reload(query.status === 'ready')}
        onHelp={() => router.push('/help')}
      />
      {/* The snackbar sits above the bottom inset, over the page. */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: theme.space['0'],
          start: theme.space['0'],
          end: theme.space['0'],
          bottom,
        }}
      >
        <AppSnackbar
          visible={refusal !== null}
          message={refusal ?? ''}
          onDismiss={() => setRefusal(null)}
          testID="privacy-consents-refusal"
        />
      </View>
    </View>
  );
}
