import { describe, expect, it } from 'vitest';
import { parseSeatShare, parseTripPriceBreakdown, parseTripPrices } from '../index.ts';

const TRIP = '11111111-1111-4111-8111-111111111111';

const row = {
  trip_id: TRIP,
  state: 'priced',
  per_seat_minor: 165,
  per_seat_lbp: 147000,
  my_locked_minor: null,
  my_final_minor: null,
};

const price = {
  tripId: TRIP,
  state: 'priced',
  perSeatMinor: 165,
  perSeatLbp: 147000,
  lockedMinor: null,
  finalMinor: null,
};

const worked = {
  driver_mode: 'auto',
  passengers: 2,
  distance_m: 12000,
  energy_per_100km: 7.5,
  peak_factor: 1.15,
  fx_lbp_per_usd: 89500,
  energy_cost_lbp: 98000,
  driver_weight: 1,
  raw_minor: 36,
  minimum_applied: false,
  energy_unit: 'l',
  fuel_grade: 'ron95',
  price_lbp_per_20l: 1500000,
  effective_on: '2026-12-22',
  decision_no: null,
};

const breakdown = {
  ...row,
  currency: 'USD',
  breakdown: worked,
  car: { make: 'Kia', model: 'Picanto', year: 2019, source: 'ademe' },
  fuel: { source: 'ipt', effective_on: '2026-12-22' },
};

describe('parseTripPrices', () => {
  it('reads the rows of get_trip_prices', () => {
    expect(parseTripPrices([row])).toEqual([price]);
    expect(parseTripPrices([])).toEqual([]);
  });

  it.each([
    ['not a list', row],
    ['an unknown state', [{ ...row, state: 'paid' }]],
    ['a negative amount', [{ ...row, per_seat_minor: -1 }]],
    ['a fraction of a cent', [{ ...row, per_seat_minor: 1.5 }]],
  ])('refuses %s', (_name, answer) => {
    expect(parseTripPrices(answer)).toBeNull();
  });
});

describe('parseTripPriceBreakdown', () => {
  it('reads how an amount was worked out', () => {
    expect(parseTripPriceBreakdown(breakdown)).toEqual({
      price: {
        ...price,
        passengers: 2,
        driverMode: 'auto',
        unavailable: null,
        working: {
          distanceM: 12000,
          energyPer100km: 7.5,
          energyUnit: 'l',
          peakFactor: 1.15,
          lbpPerUsd: 89500,
          energyCostLbp: 98000,
          energyPriceLbp: 1500000,
          driverWeight: 1,
          minimumApplied: false,
        },
        car: { make: 'Kia', model: 'Picanto', year: 2019, source: 'ademe' },
        fuel: { source: 'ipt', effectiveOn: '2026-12-22' },
      },
    });
  });

  it('reads an amount with nothing to work out', () => {
    const answer = {
      ...breakdown,
      state: 'unavailable',
      per_seat_minor: 0,
      per_seat_lbp: 0,
      breakdown: { driver_mode: 'auto', passengers: 1, unavailable: 'no_fx_rate' },
      car: null,
      fuel: null,
    };
    expect(parseTripPriceBreakdown(answer)?.price).toMatchObject({
      unavailable: 'no_fx_rate',
      working: null,
      car: null,
      fuel: null,
    });
  });

  it("reads an electric car's price per kWh", () => {
    const electric = {
      ...worked,
      energy_unit: 'kwh',
      price_lbp_per_kwh: 27000,
      price_lbp_per_20l: undefined,
    };
    expect(
      parseTripPriceBreakdown({ ...breakdown, breakdown: electric })?.price?.working,
    ).toMatchObject({ energyUnit: 'kwh', energyPriceLbp: 27000 });
  });

  it.each([
    ['litres with no fuel price', { ...worked, price_lbp_per_20l: undefined }],
    ['kWh with no electricity price', { ...worked, energy_unit: 'kwh' }],
    ['half of a working', { ...worked, fx_lbp_per_usd: undefined }],
  ])('refuses %s', (_name, working) => {
    expect(parseTripPriceBreakdown({ ...breakdown, breakdown: working })).toBeNull();
  });

  it('reads a seat the driver made free', () => {
    const answer = {
      ...breakdown,
      state: 'free',
      per_seat_minor: 0,
      per_seat_lbp: null,
      my_locked_minor: 0,
      breakdown: { driver_mode: 'free', passengers: 1 },
      car: null,
      fuel: null,
    };
    expect(parseTripPriceBreakdown(answer)?.price).toMatchObject({
      driverMode: 'free',
      perSeatLbp: null,
      lockedMinor: 0,
      working: null,
    });
  });

  it('reads nothing while cost sharing is off', () => {
    expect(parseTripPriceBreakdown(null)).toEqual({ price: null });
  });

  it('refuses a malformed answer', () => {
    expect(parseTripPriceBreakdown({ ...breakdown, breakdown: 'x' })).toBeNull();
  });
});

describe('parseSeatShare', () => {
  const answer = {
    state: 'free',
    per_seat_minor: 0,
    per_seat_lbp: 0,
    currency: 'USD',
    breakdown: { driver_mode: 'auto', passengers: 1 },
  };

  it('reads the amount for one rider', () => {
    expect(parseSeatShare(answer)).toEqual({
      share: { state: 'free', perSeatMinor: 0, perSeatLbp: 0 },
    });
  });

  it('reads nothing while cost sharing is off', () => {
    expect(parseSeatShare(null)).toEqual({ share: null });
  });

  it('refuses a malformed answer', () => {
    expect(parseSeatShare({ ...answer, state: 1 })).toBeNull();
  });
});
