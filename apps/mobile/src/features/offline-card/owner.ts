// Whose cards may be shown: the session's member. Offline with a session that has run out, auth-js answers no
// session and a network error, and the stored one still says who it is.
import { LargeSecureStore } from '../../lib/large-secure-store';
import { SESSION_STORAGE_KEY, getSupabase } from '../../lib/supabase';

export async function currentOwner(): Promise<string | null> {
  try {
    const { data, error } = await getSupabase().auth.getSession();
    if (data.session !== null) return data.session.user.id;
    if (error?.name !== 'AuthRetryableFetchError') return null;
    const raw = await new LargeSecureStore().getItem(SESSION_STORAGE_KEY);
    const stored = raw === null ? null : (JSON.parse(raw) as { user?: { id?: unknown } });
    return typeof stored?.user?.id === 'string' ? stored.user.id : null;
  } catch {
    return null;
  }
}
