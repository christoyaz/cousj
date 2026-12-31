// The cost-share rules answers (B69). Every figure here is invented.
import { describe, expect, it } from 'vitest';
import { parsePricingRules, parseRulesPublished, parseSharePreview } from './admin-pricing.ts';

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

const priced = {
  per_seat_minor: 165,
  per_seat_lbp: 148000,
  currency: 'USD',
  peak_applied: true,
  divisor: 1.5,
  trip_total_minor: 165,
  ceiling_minor: 812,
  rounded_minor: 165,
  floored_minor: 165,
  breakdown: { raw_minor: 167, energy_cost_lbp: 226472, minimum_applied: false, distance_m: 20300 },
};

describe('the cost-share preview answer', () => {
  it('reads a priced sample and one that cannot be priced', () => {
    expect(parseSharePreview(priced)).toMatchObject({ per_seat_minor: 165, ceiling_minor: 812 });
    expect(parseSharePreview({ breakdown: { unavailable: 'no_fx_rate' } })).toEqual({
      breakdown: { unavailable: 'no_fx_rate' },
    });
  });

  it('refuses a half answer', () => {
    expect(parseSharePreview({ ...priced, ceiling_minor: undefined })).toBeNull();
    expect(parseSharePreview({ breakdown: {} })).toBeNull();
  });
});
