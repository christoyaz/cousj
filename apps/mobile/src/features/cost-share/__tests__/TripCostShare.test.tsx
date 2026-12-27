// M26's cost share line (x3-pricing-impact §4.2): the server's amount, and nothing at all while cost sharing is off
// or when the read fails.
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { TripCostShare } from '../components/TripCostShare';

const mockRead = jest.fn();
const mockBreakdown = jest.fn();
jest.mock('@cousj/api-client', () => ({
  getTripPrices: (...args: unknown[]) => mockRead(...args) as unknown,
  getTripPriceBreakdown: (...args: unknown[]) => mockBreakdown(...args) as unknown,
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const price = {
  tripId: 't1',
  state: 'priced',
  perSeatMinor: 165,
  perSeatLbp: 147000,
  lockedMinor: null,
  finalMinor: null,
};
const answer = (rows: unknown[]) => mockRead.mockResolvedValue({ data: rows, error: null });
const note = 'Indicative amount: no payment in the app yet';

describe('TripCostShare (M26)', () => {
  beforeEach(() => mockRead.mockReset());

  it('says the amount, that it can drop, and that it is indicative', async () => {
    answer([price]);
    await renderWithI18n(<TripCostShare tripId="t1" />);
    expect(
      await screen.findByText('US$1.65 · drops if others join · about 147,000 LBP'),
    ).toBeOnTheScreen();
    expect(screen.getByText(note)).toBeOnTheScreen();
    expect(mockRead).toHaveBeenCalledWith({}, ['t1'], expect.anything());
  });

  it('leaves out the pounds with no rate', async () => {
    answer([{ ...price, perSeatMinor: 200, perSeatLbp: null }]);
    await renderWithI18n(<TripCostShare tripId="t1" />);
    expect(await screen.findByText('US$2.00 · drops if others join')).toBeOnTheScreen();
  });

  it('says a final amount without a drop', async () => {
    answer([{ ...price, finalMinor: 165 }]);
    await renderWithI18n(<TripCostShare tripId="t1" />);
    expect(await screen.findByText('US$1.65 · about 147,000 LBP')).toBeOnTheScreen();
  });

  it('says a settled amount even when it can no longer be worked out', async () => {
    answer([{ ...price, state: 'unavailable', finalMinor: 165 }]);
    await renderWithI18n(<TripCostShare tripId="t1" />);
    expect(await screen.findByText('US$1.65 · about 147,000 LBP')).toBeOnTheScreen();
  });

  it('never says more than the amount the rider saw when asking', async () => {
    answer([{ ...price, lockedMinor: 145 }]);
    await renderWithI18n(<TripCostShare tripId="t1" />);
    expect(await screen.findByText('US$1.45 · drops if others join')).toBeOnTheScreen();
  });

  it('says no drop when nobody else can join', async () => {
    answer([price]);
    await renderWithI18n(<TripCostShare tripId="t1" canDrop={false} />);
    expect(await screen.findByText('US$1.65 · about 147,000 LBP')).toBeOnTheScreen();
  });

  it('says Free when the amount seen when asking was nothing', async () => {
    answer([{ ...price, lockedMinor: 0 }]);
    await renderWithI18n(<TripCostShare tripId="t1" />);
    expect(await screen.findByText('Free')).toBeOnTheScreen();
  });

  it.each([
    ['free', 'Free'],
    ['unavailable', 'Free (cost share not available)'],
  ])('says a %s seat', async (state, line) => {
    answer([{ ...price, state, perSeatMinor: 0, perSeatLbp: 0 }]);
    await renderWithI18n(<TripCostShare tripId="t1" />);
    expect(await screen.findByText(line)).toBeOnTheScreen();
  });

  it.each([
    ['cost sharing off, or a trip not to be seen', { data: [], error: null }],
    ['a failed read', { data: null, error: { code: 'network', params: {} } }],
  ])('shows nothing for %s', async (_case, result) => {
    mockRead.mockResolvedValue(result);
    await renderWithI18n(<TripCostShare tripId="t1" />);
    expect(screen.queryByTestId('trip.cost_share')).toBeNull();
    expect(screen.queryByText(note)).toBeNull();
  });

  it('tells an asker the most they would pay (M27)', async () => {
    answer([price]);
    await renderWithI18n(<TripCostShare tripId="t1" ask />);
    expect(
      await screen.findByText('at most US$1.65 (locked when accepted) · about 147,000 LBP'),
    ).toBeOnTheScreen();
    expect(screen.getByText(note)).toBeOnTheScreen();
  });

  it('keeps the locked amount beside a lower one (M29)', async () => {
    answer([{ ...price, perSeatMinor: 145, lockedMinor: 165 }]);
    await renderWithI18n(<TripCostShare tripId="t1" />);
    expect(
      await screen.findByText(
        'US$1.45 · drops if others join · about 147,000 LBP · at most US$1.65',
      ),
    ).toBeOnTheScreen();
  });

  it('opens "How is this calculated?" and reads the figures only then (M57)', async () => {
    answer([price]);
    mockBreakdown.mockResolvedValue({
      data: {
        price: {
          ...price,
          passengers: 1,
          driverMode: 'auto',
          working: null,
          car: null,
          fuel: null,
        },
      },
      error: null,
    });
    await renderWithI18n(<TripCostShare tripId="t1" />);
    const link = await screen.findByRole('button', { name: 'How is this calculated?' });
    expect(mockBreakdown).not.toHaveBeenCalled();
    await fireEvent.press(link);
    expect(await screen.findByTestId('price.receipt')).toBeOnTheScreen();
    expect(mockBreakdown).toHaveBeenCalledWith({}, 't1', expect.anything());
  });

  it('says a failed read of the figures and tries again', async () => {
    answer([price]);
    mockBreakdown.mockReset();
    mockBreakdown.mockResolvedValueOnce({ data: null, error: { code: 'network' } });
    mockBreakdown.mockResolvedValueOnce({ data: { price: null }, error: null });
    await renderWithI18n(<TripCostShare tripId="t1" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'How is this calculated?' }));
    expect(await screen.findByText('These figures cannot be shown right now.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockBreakdown).toHaveBeenCalledTimes(2);
  });

  it('has no such link while asking for a seat', async () => {
    answer([price]);
    await renderWithI18n(<TripCostShare tripId="t1" ask />);
    await screen.findByTestId('trip.cost_share');
    expect(screen.queryByRole('button', { name: 'How is this calculated?' })).toBeNull();
  });
});
