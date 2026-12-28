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
const HELD = '$1.65 (test) is held for this ride until it is settled.';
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
  it('says test mode and what is still held, without saying who gets it', async () => {
    await show();
    expect(banner()).toBeOnTheScreen();
    expect(screen.getByText(HELD)).toBeOnTheScreen();
    expect(screen.queryByText(/Karim/)).toBeNull();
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

  it('reads again when the result of the ride changes', async () => {
    const view = await renderWithI18n(<ArrivalWalletNote tripId="trip-1" revision={1} />);
    await act(async () => {});
    mockHolds.mockImplementation(() => ok([]));
    await view.rerender(<ArrivalWalletNote tripId="trip-1" revision={2} />);
    await act(async () => {});
    expect(banner()).toBeNull();
  });

  it('reads nothing while the extra is off', async () => {
    mockFlag.mockImplementation(() => ok(false));
    await show();
    expect(banner()).toBeNull();
    expect(mockHolds).not.toHaveBeenCalled();
  });
});
