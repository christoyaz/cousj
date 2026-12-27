// The console's electricity and exchange rate calls (B69): the names, the arguments and the parsed answers. The
// client is faked; every figure and address is invented.
import { describe, expect, it } from 'vitest';
import {
  adminListElectricityPrices,
  adminListFxRates,
  adminSetElectricityPrice,
  adminSetFxRate,
} from './admin-rates.ts';

function fake(data: unknown) {
  const calls: [string, unknown][] = [];
  const client = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: () => {
        calls.push([name, args]);
        return Promise.resolve({ data, error: null, status: 200 });
      },
    }),
  };
  return { client: client as never, calls };
}
const signal = new AbortController().signal;

describe('the rate calls', () => {
  it('lists with no argument', async () => {
    const { client, calls } = fake({ rows: [] });
    expect((await adminListElectricityPrices(client, signal)).data).toEqual({ rows: [] });
    expect((await adminListFxRates(client, signal)).data).toEqual({ rows: [] });
    expect(calls).toEqual([
      ['admin_list_electricity_prices', undefined],
      ['admin_list_fx_rates', undefined],
    ]);
  });

  it('records with the server argument names', async () => {
    const { client, calls } = fake({ id: 4 });
    const source = { sourceUrl: 'https://prices.example.test/a', reason: 'As the source says' };
    await adminSetElectricityPrice(
      client,
      { periodMonth: '2027-03-01', tier: 'rural_above_700m', priceLbpPerKwh: 20000, ...source },
      signal,
    );
    await adminSetFxRate(client, { rate: 89750.25, effectiveOn: '2027-03-02', ...source }, signal);
    expect(calls).toEqual([
      [
        'admin_set_electricity_price',
        {
          p_period_month: '2027-03-01',
          p_tier: 'rural_above_700m',
          p_price_lbp_per_kwh: 20000,
          p_source_url: source.sourceUrl,
          p_reason: source.reason,
        },
      ],
      [
        'admin_set_fx_rate',
        {
          p_rate: 89750.25,
          p_effective_on: '2027-03-02',
          p_source_url: source.sourceUrl,
          p_reason: source.reason,
        },
      ],
    ]);
  });

  it('is a fault when the answer is not the shape', async () => {
    const { client } = fake({ rows: 'none' });
    expect((await adminListFxRates(client, signal)).error).not.toBeNull();
  });
});
