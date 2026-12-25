// M06 "Before you start" wired to the server (05 §5 M06, S0-78; §6.1; B24): what the `(onboarding)/charter`
// route shows. While the texts load, a progress bar read "Loading Before you start"; a read that failed is
// ErrorState with lib/errors.ts's sentence, Try again and Sign out; a member with nothing to accept (the first run
// already done) goes on to About you. Loaded, it is CharterScreen with the published texts, drawn by the legal
// renderer (LegalMarkdown).
// Continue accepts the texts shown and confirms 18+, asks Home for "How CoUSJ works" (S0-88), then goes to
// "About you" (M06b, S0-141), which skips itself and leaves for the index when the profile holds both choices;
// the already-onboarded way goes there too, so the gate (boot-href's bootHref sends an active member leaving
// /charter to /about-you) and this page never choose different pages. Both ways first run
// the boot again (05 §6.1: it re-runs on an account change) and go only once that run lets the member there:
// the gate still at needsOnboarding would send them back here, and this page home, in a loop. A refusal is
// a snackbar with its sentence, and the boxes unlock as they were. A refusal a newer text explains (03 §4.1's
// stale version, or invalid_state: nothing published at the awaited version) also reads the texts again, and
// the boxes clear when the texts shown change. When all was accepted but the boot run found no network, the
// snackbar says so and Continue works again. Continue stays busy until the boot run has answered. Sign out ends the
// session on this phone and goes to the index, busy until then, and runs once.
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText, type AppError, type ErrorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppProgress, AppSnackbar, ErrorState } from '../../../ui';
import { isAllowed, useBoot } from '../../boot';
import { OfflineNotice } from '../../connection';
import { showHowItWorksOnce } from '../../home';
import { useAcceptFirstRun, useFirstRunTexts, useSignOut } from '../queries';
import { CharterScreen } from './CharterScreen';

/** The code errors.unknown shows: the page's ID, the one reference this page has to give help. */
const REF = 'M06';

/** A refusal only a fresh read can get past: a text moved on since the page read it. */
function textsMovedOn({ code, params }: AppError): boolean {
  return code === 'invalid_state' || (code === 'invalid_input' && params?.rule === 'stale_version');
}

export function CharterRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const { texts, retrying, retry } = useFirstRunTexts();
  const { submitting, accept } = useAcceptFirstRun();
  const signOut = useSignOut();
  const { retry: rerunBoot } = useBoot();
  // The refusal's sentence stays while the snackbar fades out.
  const [refusal, setRefusal] = useState<ErrorText | null>(null);
  const [refused, setRefused] = useState(false);
  // The texts are accepted and the boot runs again: Continue stays busy until its answer.
  const [leaving, setLeaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const signOutStarted = useRef(false);

  // A run that gives another state, or that a newer one superseded, leaves the gate to route.
  // `arriving` runs only when the member does go home (Continue's "How CoUSJ works", 05 M11 S0-88).
  const goHome = useCallback(
    (arriving?: () => void) => {
      void rerunBoot().then((next) => {
        if (next !== null && isAllowed(next, '/')) {
          arriving?.();
          router.replace('/about-you');
          return;
        }
        setLeaving(false);
        // Accepted, but the gate could not read it: the member stays here and is told why (05 §4.4).
        if (next?.kind === 'needsOnboarding' && next.offline) {
          setRefusal(errorText({ code: 'network' }, REF));
          setRefused(true);
        }
      });
    },
    [rerunBoot, router],
  );

  const onboarded = texts.status === 'onboarded';
  useEffect(() => {
    if (onboarded) goHome();
  }, [onboarded, goHome]);

  const onSignOut = () => {
    if (signOutStarted.current) return;
    signOutStarted.current = true;
    setSigningOut(true);
    void signOut()
      .catch(() => undefined)
      .then(() => router.replace('/'));
  };

  const frame = {
    flex: 1,
    backgroundColor: theme.colors.surface,
    paddingTop: top + theme.space['6'],
    paddingBottom: bottom + theme.space['4'],
    paddingHorizontal: theme.space['6'],
  } as const;

  if (texts.status === 'failed') {
    const failure = errorText(texts.error, REF);
    return (
      <View testID="charter-route-error" style={frame}>
        <OfflineNotice loaded={false} />
        <ErrorState
          text={t(failure.key, failure.params)}
          onRetry={retry}
          retrying={retrying}
          onHelp={() => router.push('/help')}
        />
        <View style={{ alignItems: 'center' }}>
          <AppButton
            variant="text"
            label={t('common.signOut')}
            onPress={onSignOut}
            loading={signingOut}
            testID="charter-route-sign-out"
          />
        </View>
      </View>
    );
  }

  if (texts.status !== 'ready') {
    return (
      <View
        testID="charter-route-loading"
        style={{ ...frame, alignItems: 'center', justifyContent: 'center' }}
      >
        {onboarded ? null : (
          <AppProgress
            accessibilityLabel={t('common.loading.a11y', { screen: t('onboarding.charter.title') })}
          />
        )}
      </View>
    );
  }

  const { documents, awaiting } = texts;
  const onContinue = () => {
    setRefused(false);
    void accept(awaiting, documents).then((result) => {
      if (result.ok) {
        setLeaving(true);
        // Home opens with "How CoUSJ works" up, once (05 M11 S0-88).
        goHome(showHowItWorksOnce);
        return;
      }
      setRefusal(errorText(result.error, REF));
      setRefused(true);
      if (textsMovedOn(result.error)) retry();
    });
  };
  return (
    <View style={{ flex: 1 }}>
      {/* Keyed by the texts shown: boxes ticked for one version are not carried to the next. */}
      <CharterScreen
        key={documents.map(({ kind, version }) => `${kind}:${version}`).join(' ')}
        documents={documents}
        onContinue={onContinue}
        onSignOut={onSignOut}
        submitting={submitting || leaving}
        signingOut={signingOut}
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
          visible={refused}
          message={refusal === null ? '' : t(refusal.key, refusal.params)}
          onDismiss={() => setRefused(false)}
          testID="charter-refusal"
        />
      </View>
    </View>
  );
}
