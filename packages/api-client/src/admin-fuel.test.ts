// The console's fuel price calls (B69; 06 §9.12) under the caller's abort signal, settled as the other reads are.
import { describe, expect, it } from 'vitest';
import {
  adminDecideFuelPrice,
  adminListFuelPrices,
  type DecideFuelClient,
  type ListFuelClient,
} from '../index.ts';

const signal = new AbortController().signal;
const body = {
  held: [],
  rows: [],
  next_before: null,
  health: { last_good_at: null, last_failure_at: null, last_failure: null, stale: false },
};

function client(data: unknown, error: unknown = null) {
  const calls: unknown[] = [];
  const rpc = (name: string, args?: object) => ({
    abortSignal: () => {
      calls.push([name, args]);
      return Promise.resolve({ data, error, status: error === null ? 200 : 409 });
    },
  });
  return { calls, client: { rpc } as unknown as ListFuelClient & DecideFuelClient };
}

describe('adminListFuelPrices', () => {
  it('asks for the newest page, then for the one before a date', async () => {
    const fake = client(body);
    expect(await adminListFuelPrices(fake.client, {}, signal)).toEqual({ data: body, error: null });
    await adminListFuelPrices(fake.client, { before: '2027-01-05' }, signal);
    expect(fake.calls).toEqual([
      ['admin_list_fuel_prices', {}],
      ['admin_list_fuel_prices', { p_before: '2027-01-05' }],
    ]);
  });
});

describe('adminDecideFuelPrice', () => {
  it('approves or rejects by the row id, with the reason', async () => {
    const fake = client({ ids: [7], status: 'approved' });
    const input = { fuelPriceId: 7, reason: 'Matches the page' };
    await adminDecideFuelPrice(fake.client, { ...input, decision: 'approve' }, signal);
    await adminDecideFuelPrice(fake.client, { ...input, decision: 'reject' }, signal);
    const args = { p_fuel_price_id: 7, p_reason: 'Matches the page' };
    expect(fake.calls).toEqual([
      ['admin_approve_fuel_price', args],
      ['admin_reject_fuel_price', args],
    ]);
  });

  it('settles a refusal as its parsed error', async () => {
    const fake = client(null, {
      code: 'PT409',
      message: 'stale_price',
      details: null,
      hint: 'errors.stale_price',
    });
    const result = await adminDecideFuelPrice(
      fake.client,
      { fuelPriceId: 7, reason: 'Matches the page', decision: 'approve' },
      signal,
    );
    expect(result.error?.code).toBe('stale_price');
  });
});
