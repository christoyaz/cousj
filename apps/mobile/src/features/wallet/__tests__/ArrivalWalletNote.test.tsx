// What M40 says to a passenger about money still held for the ride (05 M40, §4.7 TEST MODE; X6).
import type * as ApiClient from '@cousj/api-client';
import { act, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { ArrivalWalletNote } from '../components/ArrivalWalletNote';

const mockFlag = jest.fn();
const mockHolds = jest.fn();
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<typeof ApiClient>('@cousj/api-client'),
  getFeatureFlag: (...args: unknown[]) => mockFlag(...args) as unknown,
  listWalletHolds: (...args: unknown[]) => mockHolds(...args) as unknown,
}));

const ok = (data: unknown) => Promise.resolve({ data, error: null });
const hold = { tripId: 'trip-1', amountMinor: 165, driverName: 'Karim Haddad', disputed: false };

beforeEach(() => {
  mockFlag.mockReset().mockImplementation(() => ok(true));
  mockHolds.mockReset().mockImplementation(() => ok([hold]));
});

async function show() {
  await renderWithI18n(<ArrivalWalletNote tripId="trip-1" />);
  await act(async () => {});
}

const banner = () => screen.queryByText(/TEST MODE/);

describe('ArrivalWalletNote', () => {
  it('says test mode and who the held money goes to', async () => {
    await show();
    expect(banner()).toBeOnTheScreen();
    expect(
      screen.getByText(
        '$1.65 (test) is held for this ride. It goes to Karim Haddad once the time to contest is over.',
      ),
    ).toBeOnTheScreen();
  });

  it('names no one when the server gives no name', async () => {
    mockHolds.mockImplementation(() => ok([{ ...hold, driverName: null }]));
    await show();
    expect(
      screen.getByText(
        '$1.65 (test) is held for this ride. It goes to the driver once the time to contest is over.',
      ),
    ).toBeOnTheScreen();
  });

  it('says the money waits while the ride is under review', async () => {
    mockHolds.mockImplementation(() => ok([{ ...hold, disputed: true }]));
    await show();
    expect(
      screen.getByText('$1.65 (test) is held while the ride is under review.'),
    ).toBeOnTheScreen();
  });

  it('says nothing when nothing is held for this trip', async () => {
    mockHolds.mockImplementation(() => ok([{ ...hold, tripId: 'trip-2' }]));
    await show();
    expect(banner()).toBeNull();
  });

  it('reads nothing while the extra is off', async () => {
    mockFlag.mockImplementation(() => ok(false));
    await show();
    expect(banner()).toBeNull();
    expect(mockHolds).not.toHaveBeenCalled();
  });
});
