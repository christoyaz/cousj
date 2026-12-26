// M02 wired (05 M02 as amended by S0-73..S0-76, §6.1 steps 3–6; B24): what the `(auth)/welcome` route shows.
// The gate's signed-out state gives the provider (get_public_config's auth.provider), the offline flag and
// the session-ended reason. Sign in runs signIn (sign-in.ts) with the app's client, the system browser's auth
// session (never a WebView), the build's callback and, in the e2e build, an ephemeral session; the button is
// busy until the answer and a second tap is ignored. The answer becomes M02's state: cancelled, refused (the
// error box, the button signs in again with select_account), offline (S-OFF) or S-ERR; signed in, M03's
// "Signing you in…" shows until the gate, re-run on SIGNED_IN, moves on. While the app knows it is offline
// (lib/connection.ts) the page is S-OFF and comes back by itself. For an offline that only this page or the gate
// met, the page checks again every 10 s and when the app comes back to the front: an attempt's offline
// clears (the button works again), and the gate's own offline (no provider known) asks the gate again.
// M03's route may bring a refusal (welcome-answer.ts): the red box shows for a signed-out member until the next
// Sign in, also over "cancelled", which is all the browser says when the router took the link first.
// Signed in but the gate still signed out after its 10 s limit: S-ERR, never a splash with no way out.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppState } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useConnection } from '../../../lib/connection';
import { getSupabase } from '../../../lib/supabase';
import { BOOT_TIMEOUT_MS, useBoot, type BootState } from '../../boot';
import { signIn } from '../sign-in';
import { signInBuild } from '../sign-in-build';
import { SigningInScreen } from './SigningInScreen';
import { WELCOME_REFUSED } from './welcome-answer';
import { WelcomeScreen, welcomeStateFor, type WelcomeState } from './WelcomeScreen';

/** The code errors.unknown shows: the page's ID. */
const REF = 'M02';

/** How often an offline page checks again. */
export const OFFLINE_RECHECK_MS = 10_000;

/** `returned`: the browser came back and the code is being exchanged. */
type Attempt = WelcomeState | { kind: 'returned' } | { kind: 'signedIn' };

/** M02's state from the gate's alone, before any attempt on this page. */
function fromBoot(state: BootState | null): WelcomeState {
  if (state?.kind !== 'signedOut') return { kind: 'ready' };
  if (state.offline || state.provider === null) return { kind: 'offline' };
  return state.reason === 'auth.session_expired'
    ? { kind: 'ready', notice: 'sessionExpired' }
    : { kind: 'ready' };
}

export function WelcomeRoute() {
  const router = useRouter();
  const refused = useLocalSearchParams().answer === WELCOME_REFUSED;
  const { state: boot, retry } = useBoot();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const running = useRef(false);
  // The gate's last answer: a re-run clears it (null) while it reads, and the page keeps what it showed.
  const [known, setKnown] = useState<BootState | null>(boot);
  if (boot !== null && boot !== known) setKnown(boot);

  const gateOffline = known?.kind === 'signedOut' && (known.offline || known.provider === null);
  const own: Attempt = attempt ?? fromBoot(known);
  const online: Attempt =
    refused && known?.kind === 'signedOut' && own.kind === 'ready' ? { kind: 'refused' } : own;
  // Only a page waiting for Sign in turns offline: a sign-in that is running gives its own answer.
  const { offline: noConnection } = useConnection();
  const shown: Attempt =
    noConnection && (online.kind === 'ready' || online.kind === 'refused')
      ? { kind: 'offline' }
      : online;
  const offline = shown.kind === 'offline';

  const recheck = useCallback(() => {
    setAttempt((current) => (current?.kind === 'offline' ? null : current));
    if (gateOffline) void retry();
  }, [gateOffline, retry]);

  useEffect(() => {
    if (!offline) return undefined;
    const timer = setInterval(recheck, OFFLINE_RECHECK_MS);
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') recheck();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [offline, recheck]);

  // Signed in, the gate re-runs on SIGNED_IN and moves the member on. If it still says signed out once its
  // own limit has passed, the page says so (S-ERR with Try again) rather than keep the splash up for good.
  const stillSignedOut = shown.kind === 'signedIn' && known?.kind === 'signedOut';
  useEffect(() => {
    if (!stillSignedOut) return undefined;
    const timer = setTimeout(
      () => setAttempt(welcomeStateFor({ code: 'unknown' }, REF)),
      BOOT_TIMEOUT_MS,
    );
    return () => clearTimeout(timer);
  }, [stillSignedOut]);

  const onSignIn = useCallback(() => {
    const provider = known?.kind === 'signedOut' ? known.provider : null;
    if (running.current || provider === null) return;
    const build = signInBuild();
    if (build === null) {
      setAttempt(welcomeStateFor({ code: 'unknown' }, REF));
      return;
    }
    running.current = true;
    if (refused) router.setParams({ answer: undefined });
    setAttempt({ kind: 'busy' });
    void signIn({
      auth: getSupabase().auth,
      browser: WebBrowser,
      provider,
      redirectTo: build.redirectTo,
      ephemeral: build.ephemeral,
      onReturned: () => setAttempt({ kind: 'returned' }),
    }).then((result) => {
      running.current = false;
      setAttempt(result.kind === 'signedIn' ? result : welcomeStateFor(result.error, REF));
    });
  }, [known, refused, router]);

  if (shown.kind === 'returned' || shown.kind === 'signedIn') return <SigningInScreen />;
  return <WelcomeScreen state={shown} onSignIn={onSignIn} onHelp={() => router.push('/help')} />;
}
