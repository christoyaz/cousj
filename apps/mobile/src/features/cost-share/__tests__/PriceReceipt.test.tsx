// M57, "How is this calculated?" (05 M57, S0-130; x3-pricing-impact §4.2): the server's figures as a receipt. The app
// works out no amount.
import type { TripPriceBreakdown } from '@cousj/api-client';
import { screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { PriceReceipt } from '../components/PriceReceipt';

const price: TripPriceBreakdown = {
  tripId: 't1',
  state: 'priced',
  perSeatMinor: 165,
  perSeatLbp: 147000,
  lockedMinor: null,
  finalMinor: null,
  passengers: 1,
  driverMode: 'auto',
  unavailable: null,
  working: {
    distanceM: 20300,
    energyPer100km: 6.9,
    energyUnit: 'l',
    peakFactor: 1.14,
    lbpPerUsd: 89500,
    energyCostLbp: 232000,
    energyPriceLbp: 2845000,
    driverWeight: 0.5,
    minimumApplied: false,
  },
  car: { make: 'Toyota', model: 'Yaris', year: 2019, source: 'epa' },
  fuel: { source: 'ipt', effectiveOn: '2026-09-25' },
};

const worked = price.working as NonNullable<TripPriceBreakdown['working']>;

const show = (p: Partial<TripPriceBreakdown> = {}) =>
  renderWithI18n(<PriceReceipt price={{ ...price, ...p }} />);

describe('PriceReceipt (M57)', () => {
  it('lists each factor with its value, then the amount per seat', async () => {
    await show();
    for (const text of [
      '20.3 km',
      '6.9 L/100 km',
      'Toyota Yaris 2019',
      '2,845,000 LBP per 20 L',
      '+14%',
      'Cars use more fuel in traffic',
      '1.5 shares',
      '1 passenger, the driver counts 0.5',
      'US$1.65',
    ]) {
      expect(screen.getByText(text)).toBeOnTheScreen();
    }
    // The month's short form differs between ICU versions ("Sep", "Sept").
    expect(screen.getByText(/^Official fuel price, Fri 25 Sep/)).toBeOnTheScreen();
  });

  it('leaves the peak line out off peak, and says who entered the fuel price', async () => {
    await show({
      working: { ...worked, peakFactor: 1 },
      fuel: { source: 'admin', effectiveOn: '2026-09-25' },
    });
    expect(screen.queryByText('Cars use more fuel in traffic')).toBeNull();
    expect(screen.getByText(/^Entered by CoUSJ, Fri 25 Sep/)).toBeOnTheScreen();
  });

  it('writes an electric car in kWh', async () => {
    await show({
      working: { ...worked, energyUnit: 'kwh', energyPriceLbp: 28000, energyPer100km: 15 },
    });
    expect(screen.getByText('15.0 kWh/100 km')).toBeOnTheScreen();
    expect(screen.getByText('Energy use')).toBeOnTheScreen();
    expect(screen.getByText('28,000 LBP per kWh')).toBeOnTheScreen();
  });

  it('never says more than the amount the rider was held to', async () => {
    await show({ lockedMinor: 145 });
    expect(screen.getByText('US$1.45')).toBeOnTheScreen();
    expect(screen.queryByText('US$1.65')).toBeNull();
  });

  it('says a free seat, and why there is nothing to work out', async () => {
    await show({ state: 'free', perSeatMinor: 0, driverMode: 'free', working: null });
    expect(screen.getByText('Free')).toBeOnTheScreen();
    expect(screen.queryByText('Distance')).toBeNull();
  });

  it('says an amount that cannot be worked out', async () => {
    await show({ state: 'unavailable', perSeatMinor: 0, working: null, unavailable: 'no_rate' });
    expect(screen.getByText('Free (cost share not available)')).toBeOnTheScreen();
  });

  it('says when the minimum applies', async () => {
    await show({ working: { ...worked, minimumApplied: true }, perSeatMinor: 100 });
    expect(screen.getByText('The minimum amount applies.')).toBeOnTheScreen();
  });

  it('says no minimum beside an amount it did not set (a free lock, a lowered seat)', async () => {
    const minimum = { ...worked, minimumApplied: true };
    await show({ working: minimum, perSeatMinor: 0, lockedMinor: 0 });
    expect(screen.queryByText('The minimum amount applies.')).toBeNull();
    // A seat locked below today's quote: the server folds the lock into the amount (golden G5).
    await show({ working: minimum, perSeatMinor: 65, lockedMinor: 65 });
    expect(screen.queryByText('The minimum amount applies.')).toBeNull();
    await show({ working: minimum, perSeatMinor: 100, finalMinor: 100 });
    expect(screen.queryByText('The minimum amount applies.')).toBeNull();
    await show({ working: minimum, driverMode: 'lowered', perSeatMinor: 120 });
    expect(screen.queryByText('The minimum amount applies.')).toBeNull();
  });

  it('says the minimum beside a quote below the lock', async () => {
    await show({
      working: { ...worked, minimumApplied: true },
      perSeatMinor: 100,
      lockedMinor: 145,
    });
    expect(screen.getByText('The minimum amount applies.')).toBeOnTheScreen();
  });

  it('says a driver set a maximum, and the settled amount wins', async () => {
    await show({ driverMode: 'lowered', perSeatMinor: 110, finalMinor: 110, lockedMinor: 120 });
    expect(screen.getByText('The driver set a maximum for this trip.')).toBeOnTheScreen();
    expect(screen.getByText('US$1.10')).toBeOnTheScreen();
  });

  it('says no driver maximum where there is no amount', async () => {
    await show({ driverMode: 'lowered', state: 'unavailable', perSeatMinor: 0, working: null });
    expect(screen.queryByText('The driver set a maximum for this trip.')).toBeNull();
  });
});
