// B96 (05 §9.3): on each successful read of the member's trips the booked ones of the next 24 h are kept, only
// while features.offline_card is on. A side that was not read keeps its cards; a trip whose page cannot be read
// keeps its old card; a sign-out during the save leaves nothing.
import type { MyTrip, PassengerTrip } from '@cousj/api-client';
import { clearOfflineCards, readOfflineCards, writeOfflineCards } from '../card-store';
import { saveOfflineCards, type SavePorts } from '../save';

jest.mock('../../../lib/large-secure-store', () => ({ LargeSecureStore: class {} }));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const NOW = new Date('2026-12-21T04:00:00Z');
const row = (tripId: string): MyTrip => ({
  side: 'riding',
  tripId,
  bookingId: 'b1',
  status: 'confirmed',
  changed: false,
  driver: null,
  pickupEtaAt: null,
  promisedPickupAt: null,
  departsAt: '2026-12-21T05:20:00+00:00',
  latestArrivalAt: null,
  direction: 'from_campus',
  campus: { id: 'c1', code: 'CXA', shortName: 'CXA North Hill' },
  tripStatus: 'scheduled',
  weekly: false,
});
const page = (label: string) =>
  ({
    relation: 'passenger',
    driver: { id: 'd', firstName: 'Maya', lastName: 'Khoury', verified: true },
    myBooking: { pickupLabel: label, plannedEtaAt: null, promisedAt: null },
  }) as unknown as PassengerTrip;

function setup(over: Partial<SavePorts> = {}) {
  const held = new Map<string, string>();
  const store = {
    getItem: (key: string) => Promise.resolve(held.get(key) ?? null),
    setItem: (key: string, value: string) => Promise.resolve(void held.set(key, value)),
    removeItem: (key: string) => Promise.resolve(void held.delete(key)),
  };
  const ports: SavePorts = {
    owner: () => Promise.resolve('u1'),
    enabled: () => Promise.resolve(true),
    trip: (tripId) => Promise.resolve(page(`pickup ${tripId}`)),
    store,
    ...over,
  };
  const saved = async () => (await readOfflineCards('u1', NOW, store)).map((card) => card.tripId);
  return { ports, store, held, saved };
}

describe('saveOfflineCards', () => {
  it('keeps a card of each booked trip leaving soon', async () => {
    const { ports, saved } = setup();
    await saveOfflineCards([row('a'), row('b')], 'all', NOW, ports);
    expect(await saved()).toEqual(['a', 'b']);
  });

  it('forgets a trip the read no longer has, but not one of the side it did not read', async () => {
    const { ports, store, saved } = setup();
    await saveOfflineCards([row('a')], 'all', NOW, ports);
    await saveOfflineCards([], 'driving', NOW, ports);
    expect(await saved()).toEqual(['a']);
    await saveOfflineCards([], 'riding', NOW, ports);
    expect(await saved()).toEqual([]);
    expect(await readOfflineCards('u1', NOW, store)).toEqual([]);
  });

  it('keeps the old card when the trip page cannot be read', async () => {
    let fail = false;
    const { ports, saved } = setup({
      trip: (id) => (fail ? Promise.resolve(null) : Promise.resolve(page(id))),
    });
    await saveOfflineCards([row('a')], 'all', NOW, ports);
    fail = true;
    await saveOfflineCards([row('a'), row('new')], 'all', NOW, ports);
    expect(await saved()).toEqual(['a']);
  });

  it('clears them when the feature is off, and changes nothing when it cannot be asked', async () => {
    let flag: boolean | null = true;
    const { ports, saved, held } = setup({ enabled: () => Promise.resolve(flag) });
    await saveOfflineCards([row('a')], 'all', NOW, ports);
    flag = null;
    await saveOfflineCards([], 'all', NOW, ports);
    expect(await saved()).toEqual(['a']);
    flag = false;
    await saveOfflineCards([row('a')], 'all', NOW, ports);
    expect(held.size).toBe(0);
  });

  it('writes nothing after a sign-out that came while it was reading', async () => {
    const { ports, store, held } = setup();
    ports.trip = async () => {
      await clearOfflineCards(store);
      return page('x');
    };
    await saveOfflineCards([row('a')], 'all', NOW, ports);
    expect(held.size).toBe(0);
  });

  it('writes nothing with nobody signed in, or for a member who changed meanwhile', async () => {
    let who: string | null = null;
    const { ports, held } = setup({ owner: () => Promise.resolve(who) });
    await saveOfflineCards([row('a')], 'all', NOW, ports);
    expect(held.size).toBe(0);
    who = 'u1';
    ports.trip = () => {
      who = 'u2';
      return Promise.resolve(page('x'));
    };
    await saveOfflineCards([row('a')], 'all', NOW, ports);
    expect(held.size).toBe(0);
  });

  it('never rejects', async () => {
    const { ports } = setup({ owner: () => Promise.reject(new Error('no')) });
    await expect(saveOfflineCards([row('a')], 'all', NOW, ports)).resolves.toBeUndefined();
  });

  it('clearing waits for a write under way', async () => {
    const { store, held, ports } = setup();
    await saveOfflineCards([row('a')], 'all', NOW, ports);
    const cards = await readOfflineCards('u1', NOW, store);
    let release = () => {};
    const slow = {
      ...store,
      setItem: (key: string, value: string) =>
        new Promise<void>((resolve) => {
          release = () => {
            held.set(key, value);
            resolve();
          };
        }),
    };
    const writing = writeOfflineCards('u1', cards, slow);
    const clearing = clearOfflineCards(store);
    await Promise.resolve();
    await Promise.resolve();
    release();
    await Promise.all([writing, clearing]);
    expect(held.size).toBe(0);
  });
});
