// The share card of a trip (get_trip_share_card), read as a trip page or M50 opens and held in memory, so it can
// still be shared with no network (05 §3.2). It names people: never written to disk or logged, forgotten at
// sign-out or when another account appears, and dropped as soon as the server refuses it.
import { getTripShareCard } from '@cousj/api-client';
import type { ShareCard } from '@cousj/schemas';
import { getSupabase } from '../../lib/supabase';
import { EMERGENCY_TIMEOUT_MS, endedBy } from './useEmergency';

// No answer to the question: the kept card stands. `unknown` is a gateway's fault or a request whose token could not
// be refreshed (as in useTrip); a refusal has its own code.
const NO_ANSWER = new Set(['network', 'timeout', 'edge_blocked', 'unknown']);

const kept = new Map<string, ShareCard>();
let watching = false;
let owner: string | null = null;
// Reads overlap (trip page, M50, Share): an answer older than the last one applied changes nothing.
let reads = 0;
const applied = new Map<string, number>();
// Counts the sign-outs, so a read that was still out at one keeps nothing.
let signOuts = 0;

function forget(): void {
  signOuts += 1;
  kept.clear();
}

/** The card from the server, or the one kept if the server gives no answer; null when there is neither. */
export async function readShareCard(tripId: string, left?: AbortSignal): Promise<ShareCard | null> {
  const client = getSupabase();
  if (!watching) {
    client.auth.onAuthStateChange((event, session) => {
      const user = session?.user.id ?? null;
      // A session can be removed with no event (#209), so another account's event empties it too.
      if (event === 'SIGNED_OUT' || (owner !== null && user !== null && user !== owner)) forget();
      owner = event === 'SIGNED_OUT' ? null : (user ?? owner);
    });
    watching = true;
  }
  const before = signOuts;
  const read = (reads += 1);
  const controller = new AbortController();
  const stop = () => controller.abort();
  left?.addEventListener('abort', stop);
  const timer = setTimeout(stop, EMERGENCY_TIMEOUT_MS);
  try {
    const answer = await endedBy(controller.signal, () =>
      getTripShareCard(client, tripId, controller.signal),
    ).catch(() => null);
    if (signOuts !== before) return null;
    if (answer === null || (answer.error !== null && NO_ANSWER.has(answer.error.code))) {
      return kept.get(tripId) ?? null;
    }
    if (read < (applied.get(tripId) ?? 0)) return kept.get(tripId) ?? null;
    applied.set(tripId, read);
    if (answer.error !== null) {
      kept.delete(tripId);
      return null;
    }
    kept.set(tripId, answer.data);
    return answer.data;
  } finally {
    clearTimeout(timer);
    left?.removeEventListener('abort', stop);
  }
}

/** Reads ahead: a failure here is the screen's to say, when Share is tapped. */
export function keepShareCard(tripId: string): void {
  readShareCard(tripId).catch(() => undefined);
}
