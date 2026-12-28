// The three reads of the test wallet (B83; 03 §4.11): parsed with @cousj/schemas and settled as the other reads are.
import { describe, expect, it } from 'vitest';
import {
  createClient,
  getWalletSummary,
  listWalletHistory,
  listWalletHolds,
  type Database,
  type WalletClient,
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
  return { client: client as WalletClient, calls };
}

const signal = () => new AbortController().signal;
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const ID = '00000000-0000-4000-8000-000000000001';
const AT = '2026-12-28T07:25:00+02:00';

describe('getWalletSummary', () => {
  it('calls get_wallet_summary and parses the answer', async () => {
    const { client, calls } = rpcClient(
      ok({
        eligible: true,
        paid_rides: true,
        available_minor: 1835,
        held_minor: 165,
        currency: 'USD',
        test_mode: true,
      }),
    );
    expect((await getWalletSummary(client, signal())).data).toEqual({
      eligible: true,
      paidRides: true,
      availableMinor: 1835,
      heldMinor: 165,
    });
    expect(calls).toEqual([{ name: 'get_wallet_summary', args: undefined }]);
  });

  it('money that is not test money is refused', async () => {
    const { client } = rpcClient(
      ok({
        eligible: true,
        paid_rides: true,
        available_minor: 1,
        held_minor: 0,
        currency: 'USD',
        test_mode: false,
      }),
    );
    expect((await getWalletSummary(client, signal())).error?.code).toBe('unknown');
  });
});

describe('listWalletHolds', () => {
  const row = {
    booking_id: ID,
    trip_id: ID,
    departure_at: AT,
    direction: 'to_campus',
    campus_code: 'CST',
    driver_name: null,
    amount_minor: 165,
    state: 'held',
  };

  it('parses the holds', async () => {
    const { client } = rpcClient(ok([row]));
    expect((await listWalletHolds(client, signal())).data).toEqual([
      {
        bookingId: ID,
        tripId: ID,
        departureAt: AT,
        direction: 'to_campus',
        campusCode: 'CST',
        driverName: null,
        amountMinor: 165,
        disputed: false,
      },
    ]);
  });

  it('a state it does not know is unknown', async () => {
    const { client } = rpcClient(ok([{ ...row, state: 'gone' }]));
    expect((await listWalletHolds(client, signal())).error?.code).toBe('unknown');
  });
});

describe('listWalletHistory', () => {
  const line = { id: 7, at: AT, kind: 'release', amount_minor: -165, trip_id: ID };

  it('asks for the page after the cursor', async () => {
    const { client, calls } = rpcClient(ok({ items: [line], next_cursor: 7 }));
    expect((await listWalletHistory(client, 9, signal())).data).toEqual({
      items: [{ id: 7, at: AT, kind: 'release', amountMinor: -165, tripId: ID }],
      nextCursor: 7,
    });
    expect(calls).toEqual([{ name: 'list_wallet_history', args: { p_cursor: 9 } }]);
  });

  it('asks for the first page with no cursor', async () => {
    const { client, calls } = rpcClient(ok({ items: [], next_cursor: null }));
    await listWalletHistory(client, null, signal());
    expect(calls).toEqual([{ name: 'list_wallet_history', args: {} }]);
  });
});

it('a generated client fits', () => {
  const real = createClient<Database>('http://127.0.0.1:54321', 'anon-key');
  const client: WalletClient = real;
  expect(client).toBeDefined();
});
