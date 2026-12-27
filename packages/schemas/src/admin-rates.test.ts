// The electricity and exchange rate answers (B69). Every figure and address is invented.
import { describe, expect, it } from 'vitest';
import { parseElectricityPrices, parseFxRates, parseRateRecorded } from './admin-rates.ts';

const entry = {
  id: 1,
  source_url: 'https://prices.example.test/e',
  status: 'approved',
  decided_by_name: null,
  reason: null,
  created_at: '2027-03-02T09:00:00.123456+00:00',
};

describe('the rate answers', () => {
  it('reads both lists and an entry', () => {
    const month = { ...entry, tier: 'urban_below_700m', period_month: '2027-03-01' };
    expect(
      parseElectricityPrices({ rows: [{ ...month, price_lbp_per_kwh: 20000 }] }),
    ).not.toBeNull();
    const day = { ...entry, rate_lbp_per_usd: 89750.25, effective_on: '2027-03-02' };
    expect(parseFxRates({ rows: [day] })?.rows[0]?.rate_lbp_per_usd).toBe(89750.25);
    expect(parseRateRecorded({ id: 3 })).toEqual({ id: 3 });
  });

  it('refuses a half answer', () => {
    expect(parseElectricityPrices({ rows: [entry] })).toBeNull();
    expect(parseFxRates({})).toBeNull();
    expect(parseRateRecorded(null)).toBeNull();
  });
});
