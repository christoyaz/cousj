// The share card of a trip (get_trip_share_card), read as a trip page or M50 opens and held in memory, so it can
// still be shared with no network (05 §3.2). It names people: never written to disk or logged, forgotten at
// sign-out, and dropped as soon as the server answers anything but the card.
import { getTripShareCard } from '@cousj/api-client';
import type { ShareCard } from '@cousj/schemas';
import { getSupabase } from '../../lib/supabase';
import { EMERGENCY_TIMEOUT_MS, endedBy } from './useEmergency';

const UNREACHABLE = new Set(['network', 'timeout', 'edge_blocked']);

const kept = new Map<string, ShareCard>();
let watching = false;
// Counts the sign-outs, so a read that was still out at one keeps nothing.
let signOuts = 0;

/** The card from the server, or the one kept if the server is out of reach; null when there is neither. */
export async function readShareCard(tripId: string, left?: AbortSignal): Promise<ShareCard | null> {
  const client = getSupabase();
  if (!watching) {
    client.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT') return;
      signOuts += 1;
      kept.clear();
    });
    watching = true;
  }
  const before = signOuts;
  const controller = new AbortController();
  const stop = () => controller.abort();
  left?.addEventListener('abort', stop);
  const timer = setTimeout(stop, EMERGENCY_TIMEOUT_MS);
  try {
    const answer = await endedBy(controller.signal, () =>
      getTripShareCard(client, tripId, controller.signal),
    ).catch(() => null);
    if (signOuts !== before) return null;
    if (answer === null || (answer.error !== null && UNREACHABLE.has(answer.error.code))) {
      return kept.get(tripId) ?? null;
    }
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
