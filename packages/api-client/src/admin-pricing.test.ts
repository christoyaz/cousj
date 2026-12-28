// The console's cost-share rules calls (B69): the names, the arguments and the parsed answers. The client is faked.
import { describe, expect, it } from 'vitest';
import {
  adminGetPricingSettings,
  adminPreviewSeatShare,
  adminPublishPricingSettings,
} from './admin-pricing.ts';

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

describe('the cost-share rules calls', () => {
  it('publishes the form from the version it was written from', async () => {
    const { client, calls } = fake({ version: 4 });
    const rules = {
      driver_weight: 0.5,
      min_seat_minor: 100,
      rounding_step_minor: 5,
      peak_factor: 1.14,
      peak_windows: [],
      rw_factor_epa: 1,
      rw_factor_wltp: 1.2,
      rw_factor_nedc: 1.4,
      full_cost_usd_per_km: 0.4,
      full_cost_source: 'An invented cost table',
      frozen_fuel_price_id: null,
    };
    const answer = await adminPublishPricingSettings(client, rules, 3, 'As agreed', signal);
    expect(answer.data).toEqual({ version: 4 });
    expect(calls).toEqual([
      [
        'admin_publish_pricing_settings',
        { p_body: rules, p_expected_version: 3, p_reason: 'As agreed' },
      ],
    ]);
  });

  it('previews a sample under the form, saved or not', async () => {
    const { client, calls } = fake({ breakdown: { unavailable: 'no_fuel_price' } });
    const sample = {
      km: 12,
      energy: 'fuel' as const,
      per_100km: 7,
      weekday: 1,
      time: '08:00',
      passengers: 2,
    };
    const rules = {
      driver_weight: 0.5,
      min_seat_minor: 100,
      rounding_step_minor: 5,
      peak_factor: 1.14,
      peak_windows: [],
      rw_factor_epa: 1,
      rw_factor_wltp: 1.2,
      rw_factor_nedc: 1.4,
      full_cost_usd_per_km: 0.4,
      full_cost_source: 'An invented cost table',
      frozen_fuel_price_id: null,
    };
    const answer = await adminPreviewSeatShare(client, rules, sample, signal);
    expect(answer.data).toEqual({ breakdown: { unavailable: 'no_fuel_price' } });
    expect(calls).toEqual([['admin_preview_seat_share', { p_body: rules, p_sample: sample }]]);
  });

  it('reads with no argument, and a wrong shape is a fault', async () => {
    const { client, calls } = fake({ current: 'none' });
    expect((await adminGetPricingSettings(client, signal)).error).not.toBeNull();
    expect(calls).toEqual([['admin_get_pricing_settings', undefined]]);
  });
});
