// B96: a trip's page that says a ride is off takes it off the saved card at once, without waiting for the next read
// of My trips (note b96-offline-card-screen). A page never adds a card.
import type { DriverTrip, MyTrip, PassengerTrip, RequesterTrip } from '@cousj/api-client';
import { readOfflineCards, writeOfflineCards } from '../card-store';
import type { OfflineCard } from '../card';
import { applyTripPage } from '../page';
import { saveOfflineCards, type SavePorts } from '../save';

jest.mock('../../../lib/large-secure-store', () => ({ LargeSecureStore: class {} }));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const NOW = new Date('2026-12-21T04:00:00Z');
const base = {
  direction: 'from_campus' as const,
  campus: 'CXA North Hill',
  departsAt: '2026-12-21T05:20:00+00:00',
  latestArrivalAt: null,
  savedAt: '2026-12-21T03:00:00Z',
};
const riding: OfflineCard = {
  ...base,
  tripId: 'a',
  side: 'riding',
  driverName: 'Maya Khoury',
  pickupLabel: 'Old place',
  pickupAt: null,
  promisedAt: null,
};
const driving: OfflineCard = {
  ...base,
  tripId: 'b',
  side: 'driving',
  passengers: [
    { name: 'Karim Haddad', pickupLabel: 'Stop 1', pickupAt: null },
    { name: 'Rana Saab', pickupLabel: 'Stop 2', pickupAt: null },
  ],
};

async function setup(cards: OfflineCard[] = [riding, driving]) {
  const held = new Map<string, string>();
  const store = {
    getItem: (key: string) => Promise.resolve(held.get(key) ?? null),
    setItem: (key: string, value: string) => Promise.resolve(void held.set(key, value)),
    removeItem: (key: string) => Promise.resolve(void held.delete(key)),
  };
  await writeOfflineCards('u1', cards, store);
  const ports = { owner: () => Promise.resolve('u1'), store };
  const read = () => readOfflineCards('u1', NOW, store);
  return { ports, read };
}

const passengerPage = (over: object = {}, booking: object = {}) =>
  ({
    relation: 'passenger',
    status: 'scheduled',
    departureAt: base.departsAt,
    latestArrivalAt: null,
    driver: { id: 'd', firstName: 'Maya', lastName: 'Khoury', verified: true },
    myBooking: {
      status: 'confirmed',
      pickupLabel: 'New place',
      plannedEtaAt: null,
      promisedAt: null,
      ...booking,
    },
    ...over,
  }) as unknown as PassengerTrip;

const driverPage = (seats: object[], status = 'scheduled') =>
  ({
    relation: 'driver',
    status,
    departureAt: base.departsAt,
    latestArrivalAt: null,
    seats,
    stops: [{ seq: 1, label: 'Stop 1', etaAt: null }],
  }) as unknown as DriverTrip;

const karim = {
  status: 'confirmed',
  pickupSeq: 1,
  rider: { firstName: 'Karim', lastName: 'Haddad' },
};

const ids = (cards: OfflineCard[]) => cards.map((card) => card.tripId);

describe('applyTripPage', () => {
  it.each(['cancelled', 'lapsed', 'arrived', 'completed'])(
    'removes the card of a %s trip',
    async (status) => {
      const { ports, read } = await setup();
      await applyTripPage('a', passengerPage({ status }), NOW, ports);
      expect(ids(await read())).toEqual(['b']);
    },
  );

  it.each(['cancelled', 'declined', 'no_show', 'completed'])(
    'removes the card of a seat that is %s',
    async (status) => {
      const { ports, read } = await setup();
      await applyTripPage('a', passengerPage({}, { status }), NOW, ports);
      expect(ids(await read())).toEqual(['b']);
    },
  );

  it('removes the card of a trip the member may no longer see', async () => {
    const { ports, read } = await setup();
    await applyTripPage('b', 'gone', NOW, ports);
    expect(ids(await read())).toEqual(['a']);
  });

  it('removes the card when the page is now the one of someone who only asked', async () => {
    const { ports, read } = await setup();
    await applyTripPage('a', { relation: 'requester' } as RequesterTrip, NOW, ports);
    expect(ids(await read())).toEqual(['b']);
  });

  it('brings a passenger card up to date, and drops a hidden driver name', async () => {
    const { ports, read } = await setup();
    await applyTripPage('a', passengerPage({ driver: null }), NOW, ports);
    expect((await read())[0]).toEqual({
      ...riding,
      driverName: null,
      pickupLabel: 'New place',
      savedAt: NOW.toISOString(),
    });
  });

  it('drops a passenger who is gone from a driver card, and the card with the last one', async () => {
    const { ports, read } = await setup();
    await applyTripPage('b', driverPage([karim]), NOW, ports);
    const card = (await read()).find((c) => c.tripId === 'b');
    expect(card).toEqual({
      ...driving,
      passengers: [driving.passengers[0]],
      savedAt: NOW.toISOString(),
    });
    await applyTripPage('b', driverPage([]), NOW, ports);
    expect(ids(await read())).toEqual(['a']);
  });

  it('adds no card for a trip that has none', async () => {
    const { ports, read } = await setup([]);
    await applyTripPage('a', passengerPage(), NOW, ports);
    expect(await read()).toEqual([]);
  });

  it('keeps the card of a ride whose riders are all hidden', async () => {
    const { ports, read } = await setup();
    await applyTripPage('b', driverPage([{ ...karim, rider: null }]), NOW, ports);
    expect((await read()).find((c) => c.tripId === 'b')).toMatchObject({ passengers: [] });
  });

  it("takes the trip's new times from the page", async () => {
    const { ports, read } = await setup();
    const departureAt = '2026-12-21T06:00:00+00:00';
    await applyTripPage(
      'a',
      passengerPage({ departureAt, latestArrivalAt: departureAt }),
      NOW,
      ports,
    );
    expect((await read()).find((c) => c.tripId === 'a')).toMatchObject({
      departsAt: departureAt,
      latestArrivalAt: departureAt,
    });
  });

  it('is not undone by a save that was already reading', async () => {
    const { ports, read } = await setup();
    let answer: (trip: PassengerTrip) => void = () => undefined;
    let asked: () => void = () => undefined;
    const reading = new Promise<void>((resolve) => (asked = resolve));
    const slow: SavePorts = {
      ...ports,
      enabled: () => Promise.resolve(true),
      trip: () => {
        asked();
        return new Promise<PassengerTrip>((resolve) => (answer = resolve));
      },
    };
    const row = {
      side: 'riding',
      tripId: 'a',
      status: 'confirmed',
      tripStatus: 'scheduled',
      driver: null,
      departsAt: base.departsAt,
      latestArrivalAt: null,
      direction: 'from_campus',
      campus: { shortName: 'CXA North Hill' },
    } as unknown as MyTrip;
    const save = saveOfflineCards([row], 'riding', NOW, slow);
    await reading;
    await applyTripPage('a', 'gone', NOW, ports);
    answer(passengerPage());
    await save;
    expect(ids(await read())).toEqual(['b']);
  });

  it('still lets that save make a new card when the page said the ride is on', async () => {
    const { ports, read } = await setup([]);
    let answer: (trip: PassengerTrip) => void = () => undefined;
    let asked: () => void = () => undefined;
    const reading = new Promise<void>((resolve) => (asked = resolve));
    const slow: SavePorts = {
      ...ports,
      enabled: () => Promise.resolve(true),
      trip: () => {
        asked();
        return new Promise<PassengerTrip>((resolve) => (answer = resolve));
      },
    };
    const row = {
      side: 'riding',
      tripId: 'a',
      status: 'confirmed',
      tripStatus: 'scheduled',
      driver: null,
      departsAt: base.departsAt,
      latestArrivalAt: null,
      direction: 'from_campus',
      campus: { shortName: 'CXA North Hill' },
    } as unknown as MyTrip;
    const save = saveOfflineCards([row], 'riding', NOW, slow);
    await reading;
    await applyTripPage('a', passengerPage(), NOW, ports);
    answer(passengerPage());
    await save;
    expect(ids(await read())).toEqual(['a']);
  });
});
