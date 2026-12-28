// The three reads of a seat's cost share (x3-pricing-impact §4.1), each parsed and settled as the other reads are.
import { describe, expect, it } from 'vitest';
import {
  createClient,
  getTripPriceBreakdown,
  getTripPrices,
  previewSeatShare,
  type Database,
  type SeatShareClient,
  type TripPriceBreakdownClient,
  type TripPricesClient,
} from '../index.ts';

type Answer = { data: unknown; error: unknown; status: number };

function rpcClient(answer: Answer) {
  const calls: { name: string; args: unknown }[] = [];
  const client = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: () => {
        calls.push({ name, args });
        return Promise.resolve(answer);
      },
    }),
  };
  return {
    client: client as TripPricesClient & TripPriceBreakdownClient & SeatShareClient,
    calls,
  };
}

const signal = () => new AbortController().signal;
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });

const row = {
  trip_id: 'a',
  state: 'priced',
  per_seat_minor: 165,
  per_seat_lbp: 147000,
  my_locked_minor: null,
  my_final_minor: null,
};
const price = {
  tripId: 'a',
  state: 'priced',
  perSeatMinor: 165,
  perSeatLbp: 147000,
  lockedMinor: null,
  finalMinor: null,
};

describe('getTripPrices', () => {
  it('asks for the trips given and parses the answer', async () => {
    const { client, calls } = rpcClient(ok([row]));
    expect(await getTripPrices(client, ['a', 'b'], signal())).toEqual({
      data: [price],
      error: null,
    });
    expect(calls).toEqual([{ name: 'get_trip_prices', args: { p_trip_ids: ['a', 'b'] } }]);
  });

  it('a malformed answer is unknown', async () => {
    const { client } = rpcClient(ok([{ ...row, state: 'paid' }]));
    const result = await getTripPrices(client, ['a'], signal());
    expect(result).toMatchObject({ data: null, error: { code: 'unknown' } });
  });

  it('passes a refusal on', async () => {
    const error = { code: 'PT429', message: 'rate_limited', details: null, hint: null };
    const { client } = rpcClient({ data: null, error, status: 429 });
    const result = await getTripPrices(client, ['a'], signal());
    expect(result).toMatchObject({ data: null, error: { code: 'rate_limited' } });
  });
});

describe('getTripPriceBreakdown', () => {
  const answer = {
    ...row,
    breakdown: { driver_mode: 'free', passengers: 1 },
    car: null,
    fuel: null,
  };

  it('asks for one trip and parses the answer', async () => {
    const { client, calls } = rpcClient(ok(answer));
    const result = await getTripPriceBreakdown(client, 'a', signal());
    expect(result.data?.price).toMatchObject({ ...price, driverMode: 'free', working: null });
    expect(calls).toEqual([{ name: 'get_trip_price_breakdown', args: { p_trip_id: 'a' } }]);
  });

  it('a malformed answer is unknown', async () => {
    const { client } = rpcClient(ok({ ...answer, breakdown: 'x' }));
    const result = await getTripPriceBreakdown(client, 'a', signal());
    expect(result).toMatchObject({ data: null, error: { code: 'unknown' } });
  });
});

describe('previewSeatShare', () => {
  const input = { routeQuoteId: 'q', vehicleId: 'v', departureAt: '2027-01-11T06:00:00Z' };

  it('keeps why there is no amount, and the working of one that has it', async () => {
    const none = { state: 'unavailable', per_seat_minor: 0, per_seat_lbp: 0 };
    const rejected = await previewSeatShare(
      rpcClient(ok({ ...none, breakdown: { unavailable: 'vehicle_rejected' } })).client,
      input,
      signal(),
    );
    expect(rejected.data?.share).toMatchObject({ unavailable: 'vehicle_rejected' });
    const worked = {
      driver_mode: 'auto',
      passengers: 1,
      distance_m: 12000,
      energy_per_100km: 6.5,
      energy_unit: 'l',
      price_lbp_per_20l: 1500000,
      peak_factor: 1,
      fx_lbp_per_usd: 89500,
      energy_cost_lbp: 58500,
      driver_weight: 1,
      minimum_applied: false,
    };
    const priced = await previewSeatShare(
      rpcClient(
        ok({ state: 'priced', per_seat_minor: 165, per_seat_lbp: 147000, breakdown: worked }),
      ).client,
      input,
      signal(),
    );
    expect(priced.data?.share).toMatchObject({
      passengers: 1,
      working: { distanceM: 12000, energyPriceLbp: 1500000 },
    });
  });

  it('sends the quote, the car and the departure, and parses the answer', async () => {
    const { client, calls } = rpcClient(
      ok({ state: 'priced', per_seat_minor: 165, per_seat_lbp: 147000 }),
    );
    expect(await previewSeatShare(client, input, signal())).toEqual({
      data: { share: { state: 'priced', perSeatMinor: 165, perSeatLbp: 147000 } },
      error: null,
    });
    expect(calls).toEqual([
      {
        name: 'preview_seat_share',
        args: {
          p_route_quote_id: 'q',
          p_vehicle_id: 'v',
          p_departure_at: '2027-01-11T06:00:00Z',
        },
      },
    ]);
  });

  it('a malformed answer is unknown', async () => {
    const { client } = rpcClient(ok({ state: 'priced' }));
    const result = await previewSeatShare(client, input, signal());
    expect(result).toMatchObject({ data: null, error: { code: 'unknown' } });
  });
});

it('a real client has the three calls', () => {
  const client = createClient<Database>('http://127.0.0.1:1', 'anon');
  const typed: [TripPricesClient, TripPriceBreakdownClient, SeatShareClient] = [
    client,
    client,
    client,
  ];
  expect(typed).toHaveLength(3);
});
