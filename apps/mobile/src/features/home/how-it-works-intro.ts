// "How CoUSJ works" once (05 M11 S0-88; B24): M06's Continue asks for the sheet, Home shows it until Got it,
// then never again. Kept in memory: first run happens once per account, so the request is made once, and the
// app writes nothing to the phone for it (05 §7.6's inventory is unchanged). A member who onboarded on another
// phone saw it there. If the app is closed before Got it, the sheet is not shown again (accepted: it teaches,
// it records nothing the server needs). The request is that member's: it goes when their session ends, so the next
// member on the same phone does not get it.
import { useSyncExternalStore } from 'react';
import { getSupabase } from '../../lib/supabase';
import { watchSignedIn } from '../live/live-account';

let pending = false;
/** Counts the requests and their ends, so a late read of the member's id cannot start a watch. */
let generation = 0;
let account: { stop(): void } | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = () => pending;

/** Drops the request (Got it, or its member went) and lets the watch go. */
function close(): void {
  generation += 1;
  account?.stop();
  account = null;
  pending = false;
  emit();
}

/** Watches that the member who finished the first run is still the one signed in, while the request stands. */
async function watchAccount(): Promise<void> {
  const started = generation;
  let id: unknown;
  try {
    id = (await getSupabase().auth.getSession()).data.session?.user.id;
  } catch {
    // Unread: the watch then only sees a session that is gone.
  }
  if (started !== generation) return;
  account = watchSignedIn(close, undefined, typeof id === 'string' ? id : undefined);
}

/** M06's Continue went through: Home opens with the sheet up. */
export function showHowItWorksOnce(): void {
  close();
  pending = true;
  emit();
  void watchAccount();
}

/** Whether Home shows the sheet, and Got it, which closes it for good. */
export function useHowItWorksIntro(): { visible: boolean; gotIt: () => void } {
  const visible = useSyncExternalStore(subscribe, snapshot, snapshot);
  return { visible, gotIt: close };
}
