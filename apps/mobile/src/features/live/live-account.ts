// B38a, sign-out stops the driver's sharing (08 L-2: foreground use only; §5.7 sign-out; 03 §3.16: only the stop rules
// end a session, and a closed app or a lost signal leaves it to them). While sharing runs, this watches that the
// account that started it is still signed in, and tells once when it is not: auth-js's SIGNED_OUT (the Sign out
// buttons, a refresh the server refused after the token ran out, a ban or a suspension that revoked the sessions),
// or a session that is no longer stored (twice, a second apart, with no error), since the app removes one itself without any event when GoTrue could not be
// reached (sign-in.ts, #209). It holds no position, no token and no id: it asks only whether a session exists.
import { getSupabase } from '../../lib/supabase';

/** The one thing read of a session: whose it is. */
type SessionOf = { user?: { id?: unknown } };

/** Events that bring a session (the member of that session is then the one signed in). */
const SESSION_EVENTS = new Set(['SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED', 'INITIAL_SESSION']);

/** What this needs of the auth client (supabase-js's `auth`). */
export interface AccountSource {
  onAuthStateChange(callback: (event: string, session?: SessionOf | null) => void): {
    data: { subscription: { unsubscribe(): void } };
  };
  getSession(): Promise<{ data: { session: unknown }; error?: unknown }>;
}

/** The stored session is looked at this often: it covers a removal that emitted no event. */
const LOOK_EVERY_MS = 20_000;
/**
 * A look that finds no session is made once more this long after: LargeSecureStore writes a refreshed session's key
 * before its blob, so a read between the two answers none for a few milliseconds.
 */
const CONFIRM_AFTER_MS = 1_000;

/**
 * Calls `onGone` once, the first time the account is found gone. `stop` lets the watch go (the trip ended, or
 * another begin took over); it is safe twice and after `onGone`. A store that cannot be read, or a client that is
 * not there yet, is not a sign-out: sharing is left as it is and the next look tries again. With `userId` (the member who
 * started sharing), a session of ANOTHER member, seen in an event or at a look, ends sharing at once too: a removal
 * that emitted nothing, followed within one look's time by another member's sign-in, is then not mistaken for the
 * same account. A session whose id cannot be read is no reason.
 */
export function watchSignedIn(
  onGone: () => void,
  source: () => AccountSource = () => getSupabase().auth,
  userId?: string,
): { stop(): void } {
  let done = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let confirm: ReturnType<typeof setTimeout> | undefined;
  let subscription: { unsubscribe(): void } | undefined;

  const stop = (): void => {
    done = true;
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
    if (confirm !== undefined) clearTimeout(confirm);
    confirm = undefined;
    subscription?.unsubscribe();
    subscription = undefined;
  };
  const gone = (): void => {
    if (done) return;
    stop();
    onGone();
  };
  /** True for a session that belongs to another member than the one sharing. */
  const stranger = (session: unknown): boolean => {
    if (userId === undefined || typeof session !== 'object' || session === null) return false;
    const id = (session as SessionOf).user?.id;
    return typeof id === 'string' && id !== userId;
  };
  /**
   * One look: 'empty' only for a clean "no session" (no error: a refresh that could not reach GoTrue keeps the
   * session); 'stranger' for another member's session.
   */
  const read = async (auth: AccountSource): Promise<'empty' | 'stranger' | 'kept'> => {
    try {
      const answer = await auth.getSession();
      if (stranger(answer.data.session)) return 'stranger';
      const none =
        answer.data.session === null && (answer.error === null || answer.error === undefined);
      return none ? 'empty' : 'kept';
    } catch {
      return 'kept';
    }
  };
  const empty = async (auth: AccountSource): Promise<boolean> => (await read(auth)) === 'empty';
  const look = (auth: AccountSource): void => {
    void read(auth).then((answer) => {
      if (done) return;
      if (answer === 'stranger') {
        gone();
        return;
      }
      const first = answer === 'empty';
      if (!first) return;
      confirm = setTimeout(() => {
        confirm = undefined;
        if (done) return;
        void empty(auth).then((second) => {
          if (second) gone();
        });
      }, CONFIRM_AFTER_MS);
    });
  };

  let auth: AccountSource;
  try {
    auth = source();
  } catch {
    return { stop }; // no client yet: nothing to watch, and no reason to stop sharing
  }
  try {
    subscription = auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || (SESSION_EVENTS.has(event) && stranger(session))) gone();
    }).data.subscription;
  } catch {
    // the poll below still covers it
  }
  look(auth); // signed out between the tap and now
  timer = setInterval(() => look(auth), LOOK_EVERY_MS);
  return { stop };
}
