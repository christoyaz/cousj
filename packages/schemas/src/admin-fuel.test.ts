// The console's fuel price answers (B69; 06 §9.12): admin_list_fuel_prices, approve and reject. Invented figures.
import { describe, expect, it } from 'vitest';
import { parseAdminFuelPrices, parseFuelDecision } from './admin-fuel.ts';

const row = {
  id: 7,
  grade: 'ron95',
  price_lbp_per_20l: 2400000,
  effective_on: '2027-03-09',
  decision_no: null,
  source: 'ipt',
  source_url: 'https://prices.example.test/a',
  notes: ['jump_over_bound'],
  status: 'pending',
  decided_by_name: null,
  decided_at: null,
  reason: null,
  fetched_at: '2027-03-09T09:00:00+00:00',
  change_pct: 25.5,
};
const answer = {
  held: [row],
  rows: [],
  next_before: null,
  health: { last_good_at: null, last_failure_at: null, last_failure: null, stale: true },
};

describe('parseAdminFuelPrices', () => {
  it('reads the held rows, the history, the next page and the health', () => {
    expect(parseAdminFuelPrices(answer)).toEqual(answer);
  });

  it('refuses a malformed answer rather than half a page', () => {
    expect(
      parseAdminFuelPrices({ ...answer, held: [{ ...row, price_lbp_per_20l: '1' }] }),
    ).toBeNull();
    expect(parseAdminFuelPrices({ ...answer, health: undefined })).toBeNull();
    expect(parseAdminFuelPrices(null)).toBeNull();
  });
});

describe('parseFuelDecision', () => {
  it('reads what was decided', () => {
    expect(parseFuelDecision({ ids: [7, 8], status: 'approved' })).toEqual({
      ids: [7, 8],
      status: 'approved',
    });
    expect(parseFuelDecision({ ids: [7] })).toBeNull();
  });
});
