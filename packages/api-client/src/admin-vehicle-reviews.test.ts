import { describe, expect, it } from 'vitest';
import { adminDecideVehicleReview, adminListVehicleReviews } from './admin-vehicle-reviews.ts';

const CAR = '00000000-0000-4000-8000-000000000001';
const row = {
  vehicle_id: CAR,
  vehicle_model_id: 7,
  owner: { user_id: '00000000-0000-4000-8000-0000000000a1', display_name: 'Maya Khoury' },
  make: 'Category',
  model: 'Large SUV',
  variant: null,
  category: 'large_suv',
  year: 2020,
  l_per_100km: 13.1,
  kwh_per_100km: null,
  reasons: ['category_fallback'],
  plate: 'X 1',
  created_at: '2026-12-27T10:00:00+00:00',
};

function fake(data: unknown, error: unknown = null) {
  const calls: unknown[][] = [];
  const client = {
    rpc: (...args: unknown[]) => {
      calls.push(args);
      return {
        abortSignal: () => Promise.resolve({ data, error, status: error === null ? 200 : 409 }),
      };
    },
  };
  return { client, calls };
}

const signal = new AbortController().signal;

describe('the car review calls', () => {
  it('lists the cars and drops what the console must not show', async () => {
    const { client } = fake([row]);
    const result = await adminListVehicleReviews(client, signal);
    expect(result.error).toBeNull();
    expect(result.data?.[0]?.make).toBe('Category');
    expect(JSON.stringify(result.data)).not.toContain('X 1');
  });

  it('treats a malformed list as an error', async () => {
    const { client } = fake([{ vehicle_id: 'no' }]);
    expect((await adminListVehicleReviews(client, signal)).error?.code).toBe('unknown');
  });

  it('sends what was seen with the decision, and a category only for a downgrade', async () => {
    const { client, calls } = fake({ vehicle_id: CAR, review_status: 'downgraded' });
    const seen = { vehicleId: CAR, vehicleModelId: 7, modelYear: 2020, reason: 'Checked the list' };
    await adminDecideVehicleReview(
      client,
      { ...seen, decision: 'downgrade', category: 'compact' },
      signal,
    );
    await adminDecideVehicleReview(client, { ...seen, decision: 'approve' }, signal);
    expect(calls[0]?.[1]).toEqual({
      p_vehicle_id: CAR,
      p_vehicle_model_id: 7,
      p_model_year: 2020,
      p_decision: 'downgrade',
      p_reason: 'Checked the list',
      p_category: 'compact',
    });
    expect(calls[1]?.[1]).not.toHaveProperty('p_category');
  });
});
