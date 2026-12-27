// B96 (05 §7.6, §9.3): `offline.v1`, encrypted (LargeSecureStore), one member's, gone 24 h after the trip and on
// sign-out. The store is faked by a map.
import {
  OFFLINE_CARDS_KEY,
  clearOfflineCards,
  readOfflineCards,
  writeOfflineCards,
} from '../card-store';
import type { OfflineCard } from '../card';

jest.mock('../../../lib/large-secure-store', () => ({ LargeSecureStore: class {} }));

const NOW = new Date('2026-12-21T04:00:00Z');
const card = (tripId: string, departsAt: string): OfflineCard => ({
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

function fake() {
  const held = new Map<string, string>();
  return {
    held,
    getItem: jest.fn((key: string) => Promise.resolve(held.get(key) ?? null)),
    setItem: jest.fn((key: string, value: string) => {
      held.set(key, value);
      return Promise.resolve();
    }),
    removeItem: jest.fn((key: string) => {
      held.delete(key);
      return Promise.resolve();
    }),
  };
}

describe('offline card store', () => {
  it('gives the member their own cards back, and none to another member', async () => {
    const store = fake();
    const cards = [card('a', '2026-12-21T05:20:00+00:00')];
    await writeOfflineCards('u1', cards, store);
    expect(await readOfflineCards('u1', NOW, store)).toEqual(cards);
    expect(await readOfflineCards('u2', NOW, store)).toEqual([]);
  });

  it('drops a card 24 hours after its departure', async () => {
    const store = fake();
    await writeOfflineCards(
      'u1',
      [card('old', '2026-12-20T03:59:00+00:00'), card('new', '2026-12-20T04:01:00+00:00')],
      store,
    );
    expect((await readOfflineCards('u1', NOW, store)).map((c) => c.tripId)).toEqual(['new']);
  });

  it('removes the value when there is nothing to keep, and on clear', async () => {
    const store = fake();
    await writeOfflineCards('u1', [card('a', '2026-12-21T05:20:00+00:00')], store);
    await writeOfflineCards('u1', [], store);
    expect(store.held.has(OFFLINE_CARDS_KEY)).toBe(false);
    await writeOfflineCards('u1', [card('a', '2026-12-21T05:20:00+00:00')], store);
    await clearOfflineCards(store);
    expect(store.held.size).toBe(0);
  });

  it('reads nothing from a value that is not the cards, or from a store that fails', async () => {
    const store = fake();
    for (const value of ['{', '{"v":2}', '{"v":1,"owner":"u1","cards":[{"side":"riding"}]}']) {
      store.held.set(OFFLINE_CARDS_KEY, value);
      expect(await readOfflineCards('u1', NOW, store)).toEqual([]);
    }
    store.getItem.mockRejectedValue(new Error('locked'));
    expect(await readOfflineCards('u1', NOW, store)).toEqual([]);
    store.setItem.mockRejectedValue(new Error('full'));
    await expect(
      writeOfflineCards('u1', [card('a', '2026-12-21T05:20:00+00:00')], store),
    ).resolves.toBeUndefined();
  });
});
