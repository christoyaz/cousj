// M06 "Before you start" wired to the server (05 §5 M06, S0-78; §6.1; B24): what the `(onboarding)/charter`
// route shows. While the texts load, a progress bar read "Loading Before you start"; a read that failed is
// ErrorState with lib/errors.ts's sentence and Try again; a member with nothing to accept (the first run
// already done) goes to the index. Loaded, it is CharterScreen with the published texts, each body split into
// paragraphs on its blank lines: a plain interim until the legal renderer (lib/markdown-lite.ts) is on main.
// Continue accepts the texts shown and confirms 18+, asks Home for "How CoUSJ works" (S0-88), then goes to
// "About you" (M06b, S0-141), which skips itself when the profile holds both choices and leaves for the index
// (the boot gate keeps the member off it until its rule lets an active member stay on it; see the note
// b24-about-you). The already-onboarded way goes to the index itself. Both ways first run
// the boot again (05 §6.1: it re-runs on an account change) and go only once that run lets the member there:
// the gate still at needsOnboarding would send them back here, and this page home, in a loop. A refusal is
// a snackbar with its sentence, and the boxes unlock as they were. A refusal a newer text explains (03 §4.1's
// stale version, or invalid_state: nothing published at the awaited version) also reads the texts again, and
// the boxes clear when the texts shown change. Sign out ends the session on this phone and goes to the index.
import type { LegalDocument } from '@cousj/api-client';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText, type AppError, type ErrorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppProgress, AppSnackbar, ErrorState } from '../../../ui';
import { isAllowed, useBoot } from '../../boot';
import { showHowItWorksOnce } from '../../home';
import { useAcceptFirstRun, useFirstRunTexts, useSignOut } from '../queries';
import { CharterScreen, type LegalText } from './CharterScreen';

/** The code errors.unknown shows: the page's ID, the one reference this page has to give help. */
const REF = 'M06';

/** A published text as the terms box shows it: its title, and its body's paragraphs, split on blank lines. */
export function legalText({ title, bodyMd }: LegalDocument): LegalText {
  const paragraphs = bodyMd
    .split(/\n[^\S\n]*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
  return { title, paragraphs };
}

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

  // A run that gives another state, or that a newer one superseded, leaves the gate to route.
  // `arriving` runs only when the member does go home (Continue's "How CoUSJ works", 05 M11 S0-88).
  const goHome = useCallback(
    (arriving?: () => void, to: '/' | '/about-you' = '/') => {
      void rerunBoot().then((next) => {
        if (next !== null && isAllowed(next, '/')) {
          arriving?.();
          router.replace(to);
        }
      });
    },
    [rerunBoot, router],
  );

  const onboarded = texts.status === 'onboarded';
  useEffect(() => {
    if (onboarded) goHome();
  }, [onboarded, goHome]);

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
        <ErrorState
          text={t(failure.key, failure.params)}
          onRetry={retry}
          retrying={retrying}
          onHelp={() => router.push('/help')}
        />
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
        // Home opens with "How CoUSJ works" up, once (05 M11 S0-88).
        goHome(showHowItWorksOnce, '/about-you');
        return;
      }
      setRefusal(errorText(result.error, REF));
      setRefused(true);
      if (textsMovedOn(result.error)) retry();
    });
  };
  const onSignOut = () => {
    void signOut()
      .catch(() => undefined)
      .then(() => router.replace('/'));
  };

  return (
    <View style={{ flex: 1 }}>
      {/* Keyed by the texts shown: boxes ticked for one version are not carried to the next. */}
      <CharterScreen
        key={documents.map(({ kind, version }) => `${kind}:${version}`).join(' ')}
        documents={documents.map(legalText)}
        onContinue={onContinue}
        onSignOut={onSignOut}
        submitting={submitting}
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
