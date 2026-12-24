// The chat queue of the saved trips (05 §9.3; B96): the messages still waiting for the network, sealed as the cards
// are and beside them, so they go out at the next launch under the ids they were first sent with. Only the trips
// that have a card, so nothing is kept while features.offline_card is off; gone with the card (the trip over, or
// 24 h past it) and on sign-out. One change per message, so two writers never undo each other. Never logged.
import type { QuickReplyCode } from '@cousj/api-client';
import { z } from 'zod';
import { LargeSecureStore } from '../../lib/large-secure-store';
import {
  OFFLINE_SENDS_KEY,
  clearCount,
  inTurn,
  readOfflineCards,
  type CardStore,
} from './card-store';
import { currentOwner } from './owner';

export { OFFLINE_SENDS_KEY };

const CODES = [
  'at_pickup',
  'running_5_late',
  'on_my_way',
  'running_10_late',
  'boarded',
  'cant_find_you',
] as const satisfies readonly QuickReplyCode[];

const storedSend = z.strictObject({
  clientMsgId: z.string(),
  content: z.union([
    z.strictObject({ body: z.string() }),
    z.strictObject({ quickReply: z.enum(CODES) }),
  ]),
  at: z.string(),
  failed: z.boolean(),
});
export type StoredSend = z.infer<typeof storedSend>;
const entry = storedSend.extend({ conversationId: z.string(), tripId: z.string() });
export type HeldSend = z.infer<typeof entry>;
const held = z.object({ v: z.literal(1), owner: z.string(), sends: z.array(entry) });

let secure: CardStore | null = null;
const defaultStore = (): CardStore => (secure ??= new LargeSecureStore());

async function parsed(store: CardStore): Promise<z.infer<typeof held> | null> {
  try {
    const raw = await store.getItem(OFFLINE_SENDS_KEY);
    const value = raw === null ? null : held.safeParse(JSON.parse(raw));
    return value?.success === true ? value.data : null;
  } catch {
    return null;
  }
}

async function write(store: CardStore, owner: string, sends: readonly HeldSend[]) {
  if (sends.length === 0) await store.removeItem(OFFLINE_SENDS_KEY);
  else await store.setItem(OFFLINE_SENDS_KEY, JSON.stringify({ v: 1, owner, sends }));
}

/**
 * `owner`'s messages of the trips whose card is still held. Read in turn: a value read while it is being written
 * again cannot be opened.
 */
export async function readSends(
  owner: string,
  now: Date,
  store: CardStore = defaultStore(),
): Promise<HeldSend[]> {
  let due: HeldSend[] = [];
  await inTurn(async () => {
    const value = await parsed(store);
    if (value?.owner !== owner) return;
    const trips = new Set((await readOfflineCards(owner, now, store)).map((c) => c.tripId));
    due = value.sends.filter((s) => trips.has(s.tripId));
  });
  return due;
}

/** Keeps a message, or its new state, if its trip has a card. */
export function putSend(
  conversationId: string,
  tripId: string,
  send: StoredSend,
  store: CardStore = defaultStore(),
): Promise<void> {
  const clears = clearCount();
  return inTurn(async () => {
    const owner = await currentOwner();
    // A sign-out since it was asked for: nothing is written.
    if (owner === null || clearCount() !== clears) return;
    const cards = await readOfflineCards(owner, new Date(send.at), store);
    if (!cards.some((c) => c.tripId === tripId)) return;
    const value = await parsed(store);
    const sends = value?.owner === owner ? value.sends : [];
    const { clientMsgId, content, at, failed } = send;
    const next = { clientMsgId, content, at, failed, conversationId, tripId };
    const known = sends.some((s) => s.clientMsgId === clientMsgId);
    await write(
      store,
      owner,
      known ? sends.map((s) => (s.clientMsgId === clientMsgId ? next : s)) : [...sends, next],
    );
  });
}

function change(store: CardStore, next: (sends: HeldSend[]) => HeldSend[]): Promise<void> {
  return inTurn(async () => {
    const value = await parsed(store);
    if (value !== null) await write(store, value.owner, next(value.sends));
  });
}

/** The server has it. */
export const dropSend = (clientMsgId: string, store: CardStore = defaultStore()) =>
  change(store, (sends) => sends.filter((s) => s.clientMsgId !== clientMsgId));

/** The server refused it: it waits for Retry. */
export const failSend = (clientMsgId: string, store: CardStore = defaultStore()) =>
  change(store, (sends) =>
    sends.map((s) => (s.clientMsgId === clientMsgId ? { ...s, failed: true } : s)),
  );
