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

describe('getTripPrices', () => {
  it('asks for the trips given and parses the answer', async () => {
    const { client, calls } = rpcClient(ok([]));
    expect(await getTripPrices(client, ['a', 'b'], signal())).toEqual({ data: [], error: null });
    expect(calls).toEqual([{ name: 'get_trip_prices', args: { p_trip_ids: ['a', 'b'] } }]);
  });
});

describe('getTripPriceBreakdown', () => {
  it('asks for one trip', async () => {
    const { client, calls } = rpcClient(ok(null));
    expect(await getTripPriceBreakdown(client, 'a', signal())).toEqual({
      data: { price: null },
      error: null,
    });
    expect(calls).toEqual([{ name: 'get_trip_price_breakdown', args: { p_trip_id: 'a' } }]);
  });
});

describe('previewSeatShare', () => {
  it('sends the quote, the car and the departure', async () => {
    const { client, calls } = rpcClient(ok(null));
    const input = { routeQuoteId: 'q', vehicleId: 'v', departureAt: '2027-01-11T06:00:00Z' };
    expect(await previewSeatShare(client, input, signal())).toEqual({
      data: { share: null },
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
