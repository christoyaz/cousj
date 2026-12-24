// Keeps the offline cards after each successful read of the member's trips (05 §9.3; B96): while
// features.offline_card is on, one get_trip per booked trip leaving within 24 h. Best effort: it never rejects, and
// nothing is logged.
import {
  getFeature,
  getTrip,
  listConversations,
  type DriverTrip,
  type MyTrip,
  type PassengerTrip,
} from '@cousj/api-client';
import { getSupabase } from '../../lib/supabase';
import { bookedSoon, driverCard, riderCard, type OfflineCard } from './card';
import { clearCount, clearOfflineCards, updateOfflineCards, type CardStore } from './card-store';

const TIMEOUT_MS = 10_000;

export interface SavePorts {
  /** The signed-in member's id, or null. */
  owner(): Promise<string | null>;
  /** The flag, or null when it could not be asked. */
  enabled(): Promise<boolean | null>;
  /** The trip's page for a driver or a booked passenger; 'gone' when the server says so; null when not read. */
  trip(tripId: string): Promise<DriverTrip | PassengerTrip | 'gone' | null>;
  /** The member's chats as a passenger, the conversation by trip; null when not read. */
  chats?(): Promise<ReadonlyMap<string, string> | null>;
  store?: CardStore;
}

type Side = OfflineCard['side'];

const OWNER_WAIT_MS = 3_000;

/** `work`'s answer, or null after OWNER_WAIT_MS. */
function soon<T>(work: Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), OWNER_WAIT_MS);
    }),
  ]).finally(() => clearTimeout(timer));
}

// Saves are numbered as they start: a side keeps what the newest finished save read, never an older one's.
let saves = 0;
const written: Record<Side, number> = { riding: 0, driving: 0 };

/** The card of a row whose page could not be read: the old one, with the times the list gave. */
function carried(row: MyTrip, old: OfflineCard): OfflineCard {
  const times = { departsAt: row.departsAt, latestArrivalAt: row.latestArrivalAt };
  if (row.side !== 'riding' || old.side !== 'riding') return { ...old, ...times };
  return {
    ...old,
    ...times,
    pickupAt: row.pickupEtaAt ?? old.pickupAt,
    promisedAt: row.promisedPickupAt ?? old.promisedAt,
  };
}

/** `sides` is what `rows` was read for: the cards of a side that was not read stay. */
export async function saveOfflineCards(
  rows: readonly MyTrip[],
  sides: 'all' | Side,
  now: Date,
  ports: SavePorts = productionPorts,
): Promise<void> {
  try {
    const clears = clearCount();
    const mine = ++saves;
    const read: Side[] = sides === 'all' ? ['riding', 'driving'] : [sides];
    const owner = await ports.owner();
    if (owner === null) return;
    const on = await ports.enabled();
    if (on === null) return;
    if (!on) {
      for (const side of read) written[side] = mine;
      await clearOfflineCards(ports.store);
      return;
    }
    const soonRows = bookedSoon(rows, now);
    const chats = soonRows.some((row) => row.side === 'riding')
      ? ((await ports.chats?.().catch(() => null)) ?? null)
      : null;
    const made = await Promise.all(
      soonRows.map(async (row) => {
        const trip = await ports.trip(row.tripId).catch(() => null);
        if (trip === 'gone') return null;
        if (row.side === 'riding' && trip?.relation === 'passenger') {
          return { row, card: riderCard(row, trip, now) };
        }
        if (row.side === 'driving' && trip?.relation === 'driver') {
          return { row, card: driverCard(row, trip, now) };
        }
        return { row, card: null };
      }),
    );
    await updateOfflineCards(
      owner,
      now,
      async (held) => {
        // A sign-out or another member while it was reading: nothing of this is written.
        // In the turn, so under a limit: a stalled session read must not hold up a sign-out's clear.
        if ((await soon(ports.owner())) !== owner || clearCount() !== clears) return null;
        const fresh = read.filter((side) => written[side] < mine);
        if (fresh.length === 0) return null;
        const cards = held.filter((card) => !fresh.includes(card.side));
        for (const item of made) {
          if (item === null || !fresh.includes(item.row.side)) continue;
          const old = held.find((c) => c.tripId === item.row.tripId && c.side === item.row.side);
          if (item.card?.side === 'riding') {
            // The chats not read this time: the one already known stays.
            const known = old?.side === 'riding' ? (old.conversationId ?? null) : null;
            const conversationId = chats === null ? known : (chats.get(item.row.tripId) ?? null);
            cards.push({ ...item.card, conversationId });
          } else if (item.card !== null) cards.push(item.card);
          else if (old !== undefined) cards.push(carried(item.row, old));
        }
        for (const side of fresh) written[side] = mine;
        return cards.sort((a, b) => Date.parse(a.departsAt) - Date.parse(b.departsAt));
      },
      ports.store,
    );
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
  async chats() {
    const call = new AbortController();
    const timer = setTimeout(() => call.abort(), TIMEOUT_MS);
    try {
      const { data } = await listConversations(getSupabase(), call.signal);
      if (data === null) return null;
      return new Map(data.filter((c) => c.role === 'passenger').map((c) => [c.trip.id, c.id]));
    } finally {
      clearTimeout(timer);
    }
  },
  async trip(tripId) {
    const call = new AbortController();
    const timer = setTimeout(() => call.abort(), TIMEOUT_MS);
    try {
      const { data, error } = await getTrip(getSupabase(), tripId, call.signal);
      if (error?.code === 'not_found') return 'gone';
      return data === null || data.relation === 'requester' ? null : data;
    } finally {
      clearTimeout(timer);
    }
  },
};
