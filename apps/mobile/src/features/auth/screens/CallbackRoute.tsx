// M03 wired (05 §3.2 `auth/callback`, §6.1 step 5, S0-73; B24). The browser's auth session hands the callback
// to signIn on M02; the router gets it too when Android passes the link on, or when the app restarted during
// sign-in. The route shows "Signing you in…" and completes the sign-in once, with the URL rebuilt from the
// route's own parameters (completeCallback reads it with @cousj/schemas, refuses a token or a second code,
// and shares one exchange per code with M02). Signed in, it goes where the gate's new state lands: the path
// is unguarded (05 §3.1), so the gate would leave the member here. Refused or broken, it goes back to the M02
// already in the stack (dismissTo), never a second one in front of the page that holds the answer. A refusal
// goes with it as the app's own word WELCOME_REFUSED, the only thing this route hands on: nothing of the URL.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../../lib/supabase';
import { BOOT_TIMEOUT_MS, bootHref, useBoot } from '../../boot';
import { completeCallback, isStepUpRunning } from '../sign-in';
import { signInBuild } from '../sign-in-build';
import { WELCOME_REFUSED } from './welcome-answer';
import { SigningInScreen } from './SigningInScreen';

/** How long a refused callback waits for the stored session before it counts as none (B43). */
const SESSION_READ_MS = 3000;

/** The callback URL as the phone handed it over, from the route's parameters, every value of every name. */
export function callbackUrl(
  redirectTo: string,
  params: Record<string, string | string[] | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    for (const one of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      query.append(name, one);
    }
  }
  const text = query.toString();
  return text === '' ? redirectTo : `${redirectTo}?${text}`;
}

export function CallbackRoute() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { state } = useBoot();
  const [signedIn, setSignedIn] = useState(false);
  const started = useRef(false);

  // Once per mount: the route completes the link it opened with. Failed, it leaves for M02 (unmounting).
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const build = signInBuild();
    if (build === null) {
      router.dismissTo('/welcome');
      return;
    }
    const url = callbackUrl(build.redirectTo, params);
    // A step-up (M61) is waiting for this link: the member is signed in already, so whatever the answer, the route
    // goes back to the page that asked, which reads the result of its own sign-in (B43).
    const stepUp = isStepUpRunning();
    // A refused or broken callback goes back to M02, unless the member is signed in: a step-up whose sign-in settled
    // before this effect ran (a refusal needs no network) has the page that asked for it underneath.
    const leaveAfterRefusal = async (code: string) => {
      // A session that cannot be read counts as none: the member leaves for the welcome page, never stays on the splash.
      // A read that never answers (an expired session waiting on a refresh with no network) counts as none after a short wait.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const session = await Promise.race([
        getSupabase()
          .auth.getSession()
          .then(({ data }) => data.session)
          .catch(() => null),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), SESSION_READ_MS);
        }),
      ]);
      clearTimeout(timer);
      if (session !== null && router.canGoBack()) router.back();
      else if (code === 'not_eligible') {
        router.dismissTo({ pathname: '/welcome', params: { answer: WELCOME_REFUSED } });
      } else router.dismissTo('/welcome');
    };
    void completeCallback(getSupabase().auth, url).then((result) => {
      if (stepUp) {
        if (router.canGoBack()) router.back();
        else router.replace('/privacy/delete');
      } else if (result.kind === 'signedIn') setSignedIn(true);
      else void leaveAfterRefusal(result.error.code);
    });
  }, [params, router]);

  // The gate re-runs on SIGNED_IN; until its answer is in (still signed out, or reading), the route waits,
  // up to the gate's own limit: still signed out then, it goes back to M02 rather than keep the splash up.
  // Unreachable has no route: M01's view draws over every route (issue #208).
  const waiting = signedIn && (state === null || state.kind === 'signedOut');
  useEffect(() => {
    if (!signedIn || waiting || state === null) return;
    const href = bootHref(state);
    if (href !== null) router.replace(href);
  }, [signedIn, waiting, state, router]);
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => router.dismissTo('/welcome'), BOOT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [waiting, router]);

  return <SigningInScreen />;
}
