// B96 (05 §9.3): the chat queue of the saved trips, kept encrypted beside the cards, the member's own, gone with
// the trip's card and on sign-out. The store is faked by a map.
import { clearOfflineCards, updateOfflineCards, writeOfflineCards } from '../card-store';
import type { OfflineCard } from '../card';
import {
  OFFLINE_SENDS_KEY,
  dropSend,
  failSend,
  putSend,
  readSends,
  type StoredSend,
} from '../send-store';

jest.mock('../../../lib/large-secure-store', () => ({ LargeSecureStore: class {} }));
let mockOwner: string | null = 'u1';
jest.mock('../owner', () => ({ currentOwner: () => Promise.resolve(mockOwner) }));

const NOW = new Date('2026-12-21T04:00:00Z');
const card = (tripId: string, departsAt = '2026-12-21T05:20:00+00:00'): OfflineCard => ({
  side: 'riding',
  tripId,
  direction: 'to_campus',
  campus: 'CXA North Hill',
  departsAt,
  latestArrivalAt: null,
  savedAt: NOW.toISOString(),
  driverName: 'Maya Khoury',
  pickupLabel: 'Sodeco square',
  pickupAt: null,
  promisedAt: null,
});
const send = (clientMsgId: string): StoredSend => ({
  clientMsgId,
  content: { body: 'At the gate' },
  at: NOW.toISOString(),
  failed: false,
});

function fake() {
  const held = new Map<string, string>();
  return {
    held,
    getItem: (key: string) => Promise.resolve(held.get(key) ?? null),
    setItem: (key: string, value: string) => Promise.resolve(void held.set(key, value)),
    removeItem: (key: string) => Promise.resolve(void held.delete(key)),
  };
}

beforeEach(() => {
  mockOwner = 'u1';
});

async function withCard(tripId = 't1') {
  const store = fake();
  await writeOfflineCards('u1', [card(tripId)], store);
  return store;
}

it('keeps a waiting message of a saved trip, in order, one per id', async () => {
  const store = await withCard();
  await putSend('c1', 't1', send('a'), store);
  await putSend('c1', 't1', send('b'), store);
  await putSend('c1', 't1', send('a'), store);
  expect((await readSends('u1', NOW, store)).map((s) => [s.conversationId, s.clientMsgId])).toEqual(
    [
      ['c1', 'a'],
      ['c1', 'b'],
    ],
  );
});

it('keeps nothing for a trip with no saved card, or with nobody signed in', async () => {
  const store = await withCard();
  await putSend('c1', 'other', send('a'), store);
  mockOwner = null;
  await putSend('c1', 't1', send('b'), store);
  expect(store.held.has(OFFLINE_SENDS_KEY)).toBe(false);
});

it('gives nothing to another member', async () => {
  const store = await withCard();
  await putSend('c1', 't1', send('a'), store);
  expect(await readSends('u2', NOW, store)).toEqual([]);
});

it('drops a sent message, and marks a refused one', async () => {
  const store = await withCard();
  await putSend('c1', 't1', send('a'), store);
  await putSend('c1', 't1', send('b'), store);
  await dropSend('a', store);
  await failSend('b', store);
  expect(await readSends('u1', NOW, store)).toMatchObject([{ clientMsgId: 'b', failed: true }]);
  await dropSend('b', store);
  expect(store.held.has(OFFLINE_SENDS_KEY)).toBe(false);
});

it('goes with the card: a trip that is over, or 24 hours old', async () => {
  const store = await withCard();
  await putSend('c1', 't1', send('a'), store);
  await updateOfflineCards('u1', NOW, () => Promise.resolve([card('t2')]), store);
  expect(store.held.has(OFFLINE_SENDS_KEY)).toBe(false);

  await writeOfflineCards('u1', [card('t1')], store);
  await putSend('c1', 't1', send('a'), store);
  expect(await readSends('u1', new Date('2026-12-22T05:21:00Z'), store)).toEqual([]);
});

it('is removed on sign-out, and a message written while that happens is not kept', async () => {
  const store = await withCard();
  await putSend('c1', 't1', send('a'), store);
  const late = putSend('c1', 't1', send('b'), store);
  await clearOfflineCards(store);
  await late;
  expect(store.held.size).toBe(0);
});

it('waits for a write under way, so a launch read never comes back empty', async () => {
  const store = await withCard();
  await putSend('c1', 't1', send('a'), store);
  // A rewrite in two steps, as LargeSecureStore's (new key, then the sealed value): unreadable between them.
  let finish = () => {};
  const real = store.setItem;
  store.setItem = (key, value) => {
    store.held.set(key, 'sealed under another key');
    return new Promise<undefined>((resolve) => {
      finish = () => void real(key, value).then(resolve);
    });
  };
  const rewrite = writeOfflineCards('u1', [card('t1')], store);
  await new Promise((resolve) => setImmediate(resolve));
  const read = readSends('u1', NOW, store);
  await new Promise((resolve) => setImmediate(resolve));
  store.setItem = real;
  finish();
  await rewrite;
  expect((await read).map((s) => s.clientMsgId)).toEqual(['a']);
});

it('removes the messages even when removing the cards fails', async () => {
  const store = await withCard();
  await putSend('c1', 't1', send('a'), store);
  const real = store.removeItem;
  store.removeItem = (key) =>
    key === 'offline.v1' ? Promise.reject(new Error('keystore')) : real(key);
  await clearOfflineCards(store);
  expect(store.held.has(OFFLINE_SENDS_KEY)).toBe(false);
});
