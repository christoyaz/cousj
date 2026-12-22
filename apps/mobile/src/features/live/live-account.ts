// B38a, sign-out stops the driver's sharing (08 L-2: foreground use only; §5.7 sign-out; 03 §3.16: only the stop rules
// end a session, and a closed app or a lost signal leaves it to them). While sharing runs, this watches that the
// account that started it is still signed in, and tells once when it is not: auth-js's SIGNED_OUT (the Sign out
// buttons, a refresh the server refused after the token ran out, a ban or a suspension that revoked the sessions),
// or a session that is no longer stored, since the app removes one itself without any event when GoTrue could not be
// reached (sign-in.ts, #209). It holds no position, no token and no id: it asks only whether a session exists.
import { getSupabase } from '../../lib/supabase';

/** What this needs of the auth client (supabase-js's `auth`). */
export interface AccountSource {
  onAuthStateChange(callback: (event: string) => void): {
    data: { subscription: { unsubscribe(): void } };
  };
  getSession(): Promise<{ data: { session: unknown } }>;
}

/** The stored session is looked at this often: it covers a removal that emitted no event. */
const LOOK_EVERY_MS = 20_000;

/**
 * Calls `onGone` once, the first time the account is found gone. `stop` lets the watch go (the trip ended, or
 * another begin took over); it is safe twice and after `onGone`. A store that cannot be read, or a client that is
 * not there yet, is not a sign-out: sharing is left as it is and the next look tries again.
 */
export function watchSignedIn(
  onGone: () => void,
  source: () => AccountSource = () => getSupabase().auth,
): { stop(): void } {
  let done = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let subscription: { unsubscribe(): void } | undefined;

  const stop = (): void => {
    done = true;
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
    subscription?.unsubscribe();
    subscription = undefined;
  };
  const gone = (): void => {
    if (done) return;
    stop();
    onGone();
  };
  const look = (auth: AccountSource): void => {
    auth.getSession().then(
      (answer) => {
        if (!done && answer.data.session === null) gone();
      },
      () => undefined,
    );
  };

  let auth: AccountSource;
  try {
    auth = source();
  } catch {
    return { stop }; // no client yet: nothing to watch, and no reason to stop sharing
  }
  try {
    subscription = auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') gone();
    }).data.subscription;
  } catch {
    // the poll below still covers it
  }
  look(auth); // signed out between the tap and now
  timer = setInterval(() => look(auth), LOOK_EVERY_MS);
  return { stop };
}
