// Sign out on this phone (05 §6.1 Sign-out; 08 §5.7 logout; 08 L-2). It always ends in the same place: location sharing
// stopped, the session gone from this phone and the app told (auth-js's SIGNED_OUT, which re-runs the boot gate), whatever
// the network says. Sharing ends FIRST and needs no network. auth-js 2.118 `signOut` is not used to end the session:
// with an expired access token and no network its refresh retries for about 25 s and then answers an error BEFORE it
// removes anything, so the session stayed stored and nothing was emitted; and any `signOut` left running past the page's
// wait would later remove whatever is stored then, the next member's sign-in included (the one remaining way a session can
// return is a refresh already writing when the removal runs; the removal is repeated once for it). So the phone's copy is removed by
// hand first, and `signOut` is asked only afterwards, with nothing stored: it needs no network and only emits SIGNED_OUT.
// The server's session is then ended best effort with the access token read before the removal (the call
// `signOut` itself makes): it changes nothing on the phone, so it may be left pending, and it is skipped for a token
// that has run out (GoTrue refuses it; the refresh token then expires on its own). It never rejects, so the screen can
// always go to the index. This phone only: the server's own live session is left to its stop rules (03 §3.16). Last, on the test server, the
// sign-in server's logout page opens (provider-sign-out.ts); it waits for the person, so nothing comes after it.
import type { SupabaseClient, SupportedStorage } from '@cousj/api-client';
import { removeExportCopy } from '../../lib/export-file';
import { LargeSecureStore } from '../../lib/large-secure-store';
import { unregisterPush } from '../../lib/push-native';
import { clearWaitingSends } from '../chat/waiting-sends';
import { clearOfflineCards } from '../offline-card';
import { removeStoredSession } from '../../lib/stored-session';
import { SESSION_STORAGE_KEY, getSupabase } from '../../lib/supabase';
import { endLiveSharing, liveSharingTripId } from '../live/live-start';
import { stopLiveSharing } from '../live/live-task';
import { prepareProviderSignOut } from './provider-sign-out';

/** What each step may take before the sign-out goes on without it. */
const STEP_WAIT_MS = 3_000;
/** The `signOut` after the removal reads only the empty store, so it is quick (it can wait on auth-js's own lock). */
const EMIT_WAIT_MS = 1_000;

export interface SignOutHerePorts {
  /** Stops the position's sharing (08 L-2); needs no network. */
  endSharing(): Promise<void>;
  removeChannels(): Promise<unknown>;
  unregisterPush(): Promise<void>;
  /** Removes the data export the phone may still hold (05 M60); needs no network. */
  removeExport(): void;
  /** Removes the offline trip cards (05 §9.3); needs no network. */
  clearOfflineCards(): Promise<void>;
  auth: Pick<SupabaseClient['auth'], 'signOut'>;
  /** Ends this session on GoTrue with the access token the phone held; best effort, never awaited for long. */
  revoke(accessToken: string): Promise<unknown>;
  /** The client's session store (LargeSecureStore) and its key (lib/supabase.ts SESSION_STORAGE_KEY). */
  store: Pick<SupportedStorage, 'getItem' | 'removeItem'>;
  storageKey: string;
  /** Gives what opens the provider's logout page, or null when there is none to open (provider-sign-out.ts). */
  prepareProviderSignOut(): Promise<(() => Promise<void>) | null>;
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

/** The stored session's access token while it is still good (auth-js's `expires_at`, in seconds), else undefined. */
async function liveAccessToken(
  store: SignOutHerePorts['store'],
  key: string,
  now: number,
): Promise<string | undefined> {
  try {
    const raw = await store.getItem(key);
    if (raw === null) return undefined;
    const session = JSON.parse(raw) as { access_token?: unknown; expires_at?: unknown };
    const { access_token: token, expires_at: at } = session;
    return typeof token === 'string' && typeof at === 'number' && at * 1000 > now
      ? token
      : undefined;
  } catch {
    return undefined; // unreadable: nothing to revoke with, and the removal below still runs
  }
}

export async function signOutOnThisPhone(
  ports: SignOutHerePorts = productionPorts(),
  now: () => number = Date.now,
): Promise<void> {
  // A message still waiting to be sent is this member's: dropped before anything can send it.
  clearWaitingSends();
  // Sharing first: nothing below may keep the position going.
  await clean(() => ports.endSharing(), STEP_WAIT_MS);
  await clean(() => ports.removeChannels(), STEP_WAIT_MS);
  // The push token goes while the session still holds it (B25): best effort under 3 s.
  await clean(() => ports.unregisterPush(), STEP_WAIT_MS);
  await clean(() => Promise.resolve(ports.removeExport()), STEP_WAIT_MS);
  const token = await liveAccessToken(ports.store, ports.storageKey, now());
  // Twice at most: a refresh that was already writing when the first removal ran can put its session back.
  for (let pass = 0; pass < 2; pass += 1) {
    try {
      if (!(await removeStoredSession(ports.store, ports.storageKey))) break;
    } catch {
      break; // a store that cannot be written: auth-js is still told below, the next boot reads what is left
    }
  }
  // Once no session is stored: a save that starts from here on finds nobody (05 §9.3).
  await clean(() => ports.clearOfflineCards(), STEP_WAIT_MS);
  // Nothing is stored now, so this needs no network; it makes auth-js emit SIGNED_OUT.
  await clean(() => ports.auth.signOut({ scope: 'local' }), EMIT_WAIT_MS);
  if (token !== undefined) {
    void Promise.resolve()
      .then(() => ports.revoke(token))
      .catch(() => undefined);
  }
  // Only now: the read goes through supabase-js, which asks auth-js for the session first. With one still stored
  // and run out, that refreshes it, and a refresh racing the removal can store a session again.
  const openProviderPage = await Promise.resolve()
    .then(() => ports.prepareProviderSignOut())
    .catch(() => null);
  await openProviderPage?.().catch(() => undefined);
}

/** Ends the position's sharing: the shared trip through live-start, then the task itself. Needs no network. */
export async function endSharingNow(): Promise<void> {
  const tripId = liveSharingTripId();
  try {
    if (tripId !== undefined) await endLiveSharing(tripId);
  } finally {
    await stopLiveSharing(); // the task and its channel, whatever live-start's own state said
  }
}

function productionPorts(): SignOutHerePorts {
  return {
    endSharing: endSharingNow,
    removeChannels: () => getSupabase().removeAllChannels(),
    unregisterPush,
    removeExport: removeExportCopy,
    clearOfflineCards,
    auth: getSupabase().auth,
    revoke: (accessToken) => getSupabase().auth.admin.signOut(accessToken, 'local'),
    store: new LargeSecureStore(),
    storageKey: SESSION_STORAGE_KEY,
    prepareProviderSignOut,
  };
}
