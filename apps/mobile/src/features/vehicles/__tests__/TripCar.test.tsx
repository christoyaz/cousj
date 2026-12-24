// M26's car line (05 M26; review-log X1-2, X1-11): colour and car, the plate only when the server gives it, and
// nothing at all for a trip with no car, while the extra is off or when the read fails.
import { screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { TripCar } from '../components/TripCar';

const mockRead = jest.fn();
jest.mock('@cousj/api-client', () => ({
  getTripVehicle: (...args: unknown[]) => mockRead(...args) as unknown,
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const car = {
  make: 'Zephyrine',
  model: 'Moulin',
  category: 'family_sedan',
  colour: 'grey',
  plate: 'X424242',
};
const answer = (value: unknown) => mockRead.mockResolvedValue({ data: value, error: null });

describe('TripCar (M26)', () => {
  beforeEach(() => mockRead.mockReset());

  it('says the car and its plate to a passenger the server gives it to', async () => {
    answer({ car });
    await renderWithI18n(<TripCar tripId="t1" />);
    expect(await screen.findByText('Grey Zephyrine Moulin · X 424242')).toBeOnTheScreen();
  });

  it('says the car without a plate before the seat is confirmed', async () => {
    answer({ car: { ...car, plate: null } });
    await renderWithI18n(<TripCar tripId="t1" />);
    expect(await screen.findByText('Grey Zephyrine Moulin')).toBeOnTheScreen();
  });

  it("names a category car in the app's words, not the database's", async () => {
    answer({ car: { ...car, make: 'Other', model: 'Family car' } });
    await renderWithI18n(<TripCar tripId="t1" />);
    expect(await screen.findByText('Grey Family sedan · X 424242')).toBeOnTheScreen();
  });

  it.each([
    ['a trip with no car', { data: { car: null }, error: null }],
    ['the extra off or a failed read', { data: null, error: { code: 'network', params: {} } }],
  ])('shows nothing for %s', async (_case, result) => {
    mockRead.mockResolvedValue(result);
    await renderWithI18n(<TripCar tripId="t1" />);
    expect(screen.queryByTestId('trip.car')).toBeNull();
  });
});
