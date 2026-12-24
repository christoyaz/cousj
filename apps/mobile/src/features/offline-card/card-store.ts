// `offline.v1` (05 §7.6, §9.3; B96): the cards, sealed as the session is (LargeSecureStore: AES-GCM, the key in
// SecureStore), with the member they belong to. Best effort both ways: what cannot be read is no card, what cannot
// be written is skipped. Never logged.
import { z } from 'zod';
import { LargeSecureStore } from '../../lib/large-secure-store';
import { CARD_HOURS_MS, offlineCard, type OfflineCard } from './card';

export const OFFLINE_CARDS_KEY = 'offline.v1';

export interface CardStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const held = z.object({ v: z.literal(1), owner: z.string(), cards: z.array(offlineCard) });

let secure: CardStore | null = null;
const defaultStore = (): CardStore => (secure ??= new LargeSecureStore());

/** Replaces what is held with `owner`'s cards; with none, removes it. */
export async function writeOfflineCards(
  owner: string,
  cards: readonly OfflineCard[],
  store: CardStore = defaultStore(),
): Promise<void> {
  try {
    if (cards.length === 0) await store.removeItem(OFFLINE_CARDS_KEY);
    else await store.setItem(OFFLINE_CARDS_KEY, JSON.stringify({ v: 1, owner, cards }));
  } catch {
    // The next read of the member's trips writes them again.
  }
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

export async function clearOfflineCards(store: CardStore = defaultStore()): Promise<void> {
  try {
    await store.removeItem(OFFLINE_CARDS_KEY);
  } catch {
    // Nothing to tell anyone: the owner check above keeps it from another member.
  }
}
