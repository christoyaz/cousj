// Sign out on this phone (05 §6.1 Sign-out; 08 §5.7 logout; 08 L-2). It always ends in the same place: location sharing
// stopped, the session gone from this phone and the app told (auth-js's SIGNED_OUT, which re-runs the boot gate), whatever
// the network says. Sharing ends FIRST and needs no network, so even a sign-out that then waits on GoTrue has already
// stopped the position. auth-js 2.118 `_signOut` answers an error before it removes anything when the stored access
// token is expired and its refresh cannot reach GoTrue (that refresh retries for about 25 s), so the session stayed
// stored and nothing was emitted; an expired session is therefore removed by hand before auth-js is asked, and any
// answer that is not clean (an error, a throw, no answer in time) is followed by the same removal and one more
// `signOut`, which then finds nothing stored, needs no network and emits SIGNED_OUT. It never rejects, so the screen
// can always go to the index. This phone only: the server's own live session is left to its stop rules (03 §3.16).
import type { SupabaseClient, SupportedStorage } from '@cousj/api-client';
import { LargeSecureStore } from '../../lib/large-secure-store';
import { unregisterPush } from '../../lib/push-native';
import { SESSION_STORAGE_KEY, getSupabase } from '../../lib/supabase';
import { endLiveSharing, liveSharingTripId } from '../live/live-start';
import { stopLiveSharing } from '../live/live-task';
import { removeStoredSession } from './sign-in';

/** What each step may take before the sign-out goes on without it. */
const STEP_WAIT_MS = 3_000;
/** How long GoTrue is given to end the session; past it the phone's copy is removed and auth-js is told. */
export const SIGN_OUT_WAIT_MS = 5_000;
/** The second `signOut` after a forced removal reads only the empty store, so it is quick. */
const EMIT_WAIT_MS = 1_000;

export interface SignOutHerePorts {
  /** Stops the position's sharing (08 L-2); needs no network. */
  endSharing(): Promise<void>;
  removeChannels(): Promise<unknown>;
  unregisterPush(): Promise<void>;
  auth: Pick<SupabaseClient['auth'], 'signOut'>;
  /** The client's session store (LargeSecureStore) and its key (lib/supabase.ts SESSION_STORAGE_KEY). */
  store: Pick<SupportedStorage, 'getItem' | 'removeItem'>;
  storageKey: string;
}

/** Waits for `work`, at most `ms`; true only when it answered clean (no throw, no `error`) in time. */
async function clean(work: () => Promise<unknown>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = await Promise.race([
      Promise.resolve()
        .then(work)
        .then(
          (value) => ({ value }),
          () => ({ failed: true }),
        ),
      new Promise<{ failed: true }>((resolve) => {
        timer = setTimeout(() => resolve({ failed: true }), ms);
      }),
    ]);
    if ('failed' in answer) return false;
    const error = (answer.value as { error?: unknown } | null | undefined)?.error;
    return error === null || error === undefined;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** True when a session is stored and its access token has run out, so auth-js would refresh it before anything else. */
async function expiredSession(
  store: SignOutHerePorts['store'],
  key: string,
  now: number,
): Promise<boolean> {
  try {
    const raw = await store.getItem(key);
    if (raw === null) return false;
    const at = (JSON.parse(raw) as { expires_at?: unknown }).expires_at;
    return typeof at === 'number' && at * 1000 <= now;
  } catch {
    return false; // unreadable: the clean path below still removes it when auth-js does not
  }
}

/** The phone's copy removed by hand, then auth-js told: with nothing stored its `signOut` emits SIGNED_OUT at once. */
async function forceOut(ports: SignOutHerePorts, wait: boolean): Promise<void> {
  try {
    await removeStoredSession(ports.store, ports.storageKey);
  } catch {
    // nothing more can be done here; the next boot reads whatever is left
  }
  const told = clean(() => ports.auth.signOut({ scope: 'local' }), EMIT_WAIT_MS);
  if (wait) await told;
}

export async function signOutOnThisPhone(
  ports: SignOutHerePorts = productionPorts(),
  now: () => number = Date.now,
): Promise<void> {
  // Sharing first: nothing below may keep the position going.
  await clean(() => ports.endSharing(), STEP_WAIT_MS);
  await clean(() => ports.removeChannels(), STEP_WAIT_MS);
  // The push token goes while the session still holds it (B25): best effort under 3 s.
  await clean(() => ports.unregisterPush(), STEP_WAIT_MS);
  if (await expiredSession(ports.store, ports.storageKey, now())) {
    await forceOut(ports, true);
    return;
  }
  const first = Promise.resolve().then(() => ports.auth.signOut({ scope: 'local' }));
  if (await clean(() => first, SIGN_OUT_WAIT_MS)) return;
  await forceOut(ports, true);
  // A slow answer that ends in an error later must not leave a session saved by a refresh that came back.
  void first.then(
    (answer) => (answer.error === null ? undefined : forceOut(ports, false)),
    () => forceOut(ports, false),
  );
}

function productionPorts(): SignOutHerePorts {
  return {
    endSharing: async () => {
      const tripId = liveSharingTripId();
      if (tripId !== undefined) await endLiveSharing(tripId);
      await stopLiveSharing(); // a task the module's own state no longer names
    },
    removeChannels: () => getSupabase().removeAllChannels(),
    unregisterPush,
    auth: getSupabase().auth,
    store: new LargeSecureStore(),
    storageKey: SESSION_STORAGE_KEY,
  };
}
