// `offline.v1` (05 §7.6, §9.3; B96): the cards, sealed as the session is (LargeSecureStore: AES-GCM, the key in
// SecureStore), with the member they belong to. Best effort both ways: what cannot be read is no card, what cannot
// be written is skipped. Never logged.
import { z } from 'zod';
import { LargeSecureStore } from '../../lib/large-secure-store';
import { CARD_HOURS_MS, offlineCard, type OfflineCard } from './card';

export const OFFLINE_CARDS_KEY = 'offline.v1';
/** The saved trips' waiting messages (send-store.ts): removed here when their card goes. */
export const OFFLINE_SENDS_KEY = 'offline.v1.sends';

export interface CardStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const held = z.object({ v: z.literal(1), owner: z.string(), cards: z.array(offlineCard) });

let secure: CardStore | null = null;
const defaultStore = (): CardStore => (secure ??= new LargeSecureStore());

// One write or removal at a time, so a clear is never overtaken by a write that was already sealing.
let last: Promise<unknown> = Promise.resolve();
export function inTurn(work: () => Promise<void>): Promise<void> {
  const next = last.then(work, work).catch(() => undefined);
  last = next;
  return next;
}

let clears = 0;
/** How many times the cards were cleared: a save that saw another number gives up. */
export const clearCount = (): number => clears;

/** Replaces what is held with `owner`'s cards; with none, removes it. */
export function writeOfflineCards(
  owner: string,
  cards: readonly OfflineCard[],
  store: CardStore = defaultStore(),
): Promise<void> {
  // What cannot be written is written again after the next read of the member's trips.
  return inTurn(() => (cards.length === 0 ? removeAll(store) : keep(store, owner, cards)));
}

const sent = z.object({ owner: z.string(), sends: z.array(z.looseObject({ tripId: z.string() })) });

// The messages first, and each tried whatever the other does.
async function removeAll(store: CardStore): Promise<void> {
  await Promise.allSettled([
    store.removeItem(OFFLINE_SENDS_KEY),
    store.removeItem(OFFLINE_CARDS_KEY),
  ]);
}

/** Writes the cards, and drops the waiting messages of every trip that no longer has one. */
async function keep(store: CardStore, owner: string, cards: readonly OfflineCard[]) {
  await store.setItem(OFFLINE_CARDS_KEY, JSON.stringify({ v: 1, owner, cards }));
  const raw = await store.getItem(OFFLINE_SENDS_KEY);
  if (raw === null) return;
  const value = sent.safeParse(asJson(raw));
  const trips = new Set(cards.map((c) => c.tripId));
  const sends =
    value.success && value.data.owner === owner
      ? value.data.sends.filter((s) => trips.has(s.tripId))
      : [];
  if (sends.length === 0) await store.removeItem(OFFLINE_SENDS_KEY);
  else await store.setItem(OFFLINE_SENDS_KEY, JSON.stringify({ v: 1, owner, sends }));
}

/** `owner`'s cards that are still due: another member's are never given. */
export async function readOfflineCards(
  owner: string,
  now: Date,
  store: CardStore = defaultStore(),
): Promise<OfflineCard[]> {
  try {
    const raw = await store.getItem(OFFLINE_CARDS_KEY);
    if (raw === null) return [];
    const parsed = held.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.owner !== owner) return [];
    return parsed.data.cards.filter(
      (card) => now.getTime() - Date.parse(card.departsAt) <= CARD_HOURS_MS,
    );
  } catch {
    return [];
  }
}

/** `readOfflineCards` once no write is under way, for a screen: never from inside a turn, which it would wait on. */
export async function readSettledCards(owner: string, now: Date): Promise<OfflineCard[]> {
  let cards: OfflineCard[] = [];
  await inTurn(async () => {
    cards = await readOfflineCards(owner, now);
  });
  return cards;
}

export function clearOfflineCards(store: CardStore = defaultStore()): Promise<void> {
  clears += 1;
  // A removal that fails is not reported: the owner check above keeps the cards from another member.
  return inTurn(() => removeAll(store));
}

/**
 * Reads `owner`'s cards and writes what `change` makes of them as one turn, so no other write or clear comes
 * between. `change` answers null to leave them as they are.
 */
export function updateOfflineCards(
  owner: string,
  now: Date,
  change: (held: OfflineCard[]) => Promise<OfflineCard[] | null>,
  store: CardStore = defaultStore(),
): Promise<void> {
  return inTurn(async () => {
    const next = await change(await readOfflineCards(owner, now, store));
    if (next === null) return;
    if (next.length === 0) await removeAll(store);
    else await keep(store, owner, next);
  });
}

function asJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Deletes the cards that are past, and a value that is no cards (05 §9.3: gone 24 h after the trip). */
export function pruneOfflineCards(now: Date, store: CardStore = defaultStore()): Promise<void> {
  return inTurn(async () => {
    const raw = await store.getItem(OFFLINE_CARDS_KEY);
    if (raw === null) return store.removeItem(OFFLINE_SENDS_KEY);
    const parsed = held.safeParse(asJson(raw));
    if (!parsed.success) {
      await removeAll(store);
      return;
    }
    const { owner, cards } = parsed.data;
    const due = cards.filter((card) => now.getTime() - Date.parse(card.departsAt) <= CARD_HOURS_MS);
    if (due.length === cards.length) return;
    if (due.length === 0) await removeAll(store);
    else await keep(store, owner, due);
  });
}
