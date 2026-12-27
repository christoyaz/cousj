// Whose cards may be shown: the member of the session stored on the phone. Not asked of auth-js: offline with a run
// out session its getSession() retries the refresh for about 25 s first. Sign-out removes the stored session before
// anything else is cleared, and a refused refresh removes it too.
import { LargeSecureStore } from '../../lib/large-secure-store';
import { SESSION_STORAGE_KEY } from '../../lib/supabase';

export async function currentOwner(): Promise<string | null> {
  try {
    const raw = await new LargeSecureStore().getItem(SESSION_STORAGE_KEY);
    const stored = raw === null ? null : (JSON.parse(raw) as { user?: { id?: unknown } } | null);
    return typeof stored?.user?.id === 'string' ? stored.user.id : null;
  } catch {
    return null;
  }
}
