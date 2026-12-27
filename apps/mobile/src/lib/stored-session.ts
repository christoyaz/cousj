// What supabase-js keeps of a session in the app's storage, and its removal (08 §5.7).
import type { SupportedStorage } from '@cousj/api-client';

/**
 * The key of the stored session, named here so Sign out can remove it itself when supabase-js could not
 * (08 §5.7; features/auth/sign-in.ts). supabase-js keeps the PKCE verifier and the user beside it.
 */
export const SESSION_STORAGE_KEY = 'sb-cousj-auth-token';

// What supabase-js 2.118 stores under the session's key: the session, the user, and the PKCE verifiers of
// its sign-in flows with their index (auth-js lib/helpers.ts). Removed here when supabase-js could not.
const FLOW_ID = /^[A-Za-z0-9-]{1,64}$/;

/**
 * Removes the stored session, its user and the PKCE verifiers. Its answer: whether a session was still
 * stored, which only this removal ended (auth-js emits SIGNED_OUT when it removed it itself, 2.118
 * `_signOut`, even when it then answers an error); a store that cannot be read counts as one.
 */
export async function removeStoredSession(
  store: Pick<SupportedStorage, 'getItem' | 'removeItem'>,
  key: string,
): Promise<boolean> {
  let stored: boolean;
  try {
    stored = (await store.getItem(key)) !== null;
  } catch {
    stored = true;
  }
  const index = `${key}-flows-code-verifier`;
  let flows: unknown;
  try {
    flows = JSON.parse((await store.getItem(index)) ?? '[]');
  } catch {
    flows = [];
  }
  const ids = Array.isArray(flows)
    ? flows.filter((id): id is string => typeof id === 'string' && FLOW_ID.test(id))
    : [];
  const keys = [key, `${key}-user`, `${key}-code-verifier`];
  for (const id of ids) keys.push(`${key}-flow-${id}-code-verifier`);
  for (const name of [...keys, index]) await store.removeItem(name);
  return stored;
}

/**
 * Before #210 named the storage key, supabase-js used its default, made from the server's host. A development
 * phone signed in on such a build still holds that session: it is removed (#217). A host that gives the pinned
 * name is left alone, since that is the session in use.
 */
export async function removeOldDefaultSession(
  store: Pick<SupportedStorage, 'getItem' | 'removeItem'>,
  supabaseUrl: string,
): Promise<void> {
  const oldKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
  if (oldKey !== SESSION_STORAGE_KEY) await removeStoredSession(store, oldKey);
}
