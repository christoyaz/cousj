// Keeps the offline cards after each successful read of the member's trips (05 §9.3; B96): while
// features.offline_card is on, one get_trip per booked trip leaving within 24 h. Best effort: it never rejects, and
// nothing is logged.
import {
  getFeature,
  getTrip,
  type DriverTrip,
  type MyTrip,
  type PassengerTrip,
} from '@cousj/api-client';
import { getSupabase } from '../../lib/supabase';
import { bookedSoon, driverCard, riderCard, type OfflineCard } from './card';
import {
  clearCount,
  clearOfflineCards,
  readOfflineCards,
  writeOfflineCards,
  type CardStore,
} from './card-store';

const TIMEOUT_MS = 10_000;

export interface SavePorts {
  /** The signed-in member's id, or null. */
  owner(): Promise<string | null>;
  /** The flag, or null when it could not be asked. */
  enabled(): Promise<boolean | null>;
  /** The trip's page for a driver or a booked passenger, or null. */
  trip(tripId: string): Promise<DriverTrip | PassengerTrip | null>;
  store?: CardStore;
}

/** `sides` is what `rows` was read for: the cards of a side that was not read stay. */
export async function saveOfflineCards(
  rows: readonly MyTrip[],
  sides: 'all' | 'driving' | 'riding',
  now: Date,
  ports: SavePorts = productionPorts,
): Promise<void> {
  try {
    const clears = clearCount();
    const owner = await ports.owner();
    if (owner === null) return;
    const on = await ports.enabled();
    if (on === null) return;
    if (!on) {
      await clearOfflineCards(ports.store);
      return;
    }
    const made = await Promise.all(
      bookedSoon(rows, now).map(async (row) => {
        const trip = await ports.trip(row.tripId).catch(() => null);
        if (row.side === 'riding' && trip?.relation === 'passenger')
          return riderCard(row, trip, now);
        if (row.side === 'driving' && trip?.relation === 'driver')
          return driverCard(row, trip, now);
        return row;
      }),
    );
    const held = await readOfflineCards(owner, now, ports.store);
    const cards: OfflineCard[] = sides === 'all' ? [] : held.filter((card) => card.side !== sides);
    for (const item of made) {
      if ('savedAt' in item) cards.push(item);
      else cards.push(...held.filter((c) => c.tripId === item.tripId && c.side === item.side));
    }
    // A sign-out or another member while it was reading: nothing of this is written.
    if (clearCount() !== clears || (await ports.owner()) !== owner) return;
    cards.sort((a, b) => Date.parse(a.departsAt) - Date.parse(b.departsAt));
    await writeOfflineCards(owner, cards, ports.store);
  } catch {
    // The next read tries again.
  }
}

const productionPorts: SavePorts = {
  async owner() {
    const { data } = await getSupabase().auth.getSession();
    return data.session?.user.id ?? null;
  },
  async enabled() {
    const call = new AbortController();
    const timer = setTimeout(() => call.abort(), TIMEOUT_MS);
    try {
      return (await getFeature(getSupabase(), 'offline_card', call.signal)).data;
    } finally {
      clearTimeout(timer);
    }
  },
  async trip(tripId) {
    const call = new AbortController();
    const timer = setTimeout(() => call.abort(), TIMEOUT_MS);
    try {
      const { data } = await getTrip(getSupabase(), tripId, call.signal);
      return data === null || data.relation === 'requester' ? null : data;
    } finally {
      clearTimeout(timer);
    }
  },
};
