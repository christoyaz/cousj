// The cost-share rules answers (B69). Every figure here is invented.
import { describe, expect, it } from 'vitest';
import { parsePricingRules, parseRulesPublished } from './admin-pricing.ts';

const version = {
  version: 3,
  effective_from: '2027-03-02T09:00:00.123456+00:00',
  driver_weight: 0.5,
  min_seat_minor: 100,
  rounding_step_minor: 5,
  peak_factor: 1.14,
  peak_windows: [{ days: [1, 2], start: '07:00', end: '09:00' }],
  rw_factor_epa: 1,
  rw_factor_wltp: 1.2,
  rw_factor_nedc: 1.4,
  full_cost_usd_per_km: 0.4,
  full_cost_source: 'An invented cost table',
  frozen_fuel_price_id: null,
  created_by_name: null,
  reason: 'As agreed in the test',
  created_at: '2027-03-02T09:00:00+00:00',
};

describe('the cost-share rules answers', () => {
  it('reads the version in force, the history and a publish', () => {
    const read = parsePricingRules({ current: version, history: [version] });
    expect(read?.current.peak_windows[0]?.days).toEqual([1, 2]);
    expect(parseRulesPublished({ version: 4 })).toEqual({ version: 4 });
  });

  it('refuses a half answer', () => {
    expect(parsePricingRules({ current: null, history: [] })).toBeNull();
    expect(parsePricingRules({ current: { ...version, peak_windows: 'all' } })).toBeNull();
    expect(parseRulesPublished({})).toBeNull();
  });
});
