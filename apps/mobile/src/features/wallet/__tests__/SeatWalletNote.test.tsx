// What M27 says about money while paid rides are on (05 §4.7, M27's X6 balance check; X6).
import type * as ApiClient from '@cousj/api-client';
import { act, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { SeatWalletNote } from '../components/SeatWalletNote';

const mockFlag = jest.fn();
const mockSummary = jest.fn();
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<typeof ApiClient>('@cousj/api-client'),
  getFeatureFlag: (...args: unknown[]) => mockFlag(...args) as unknown,
  getWalletSummary: (...args: unknown[]) => mockSummary(...args) as unknown,
}));

const ok = <T,>(data: T) => Promise.resolve({ data, error: null });
const summary = { eligible: true, paidRides: true, availableMinor: 2000, heldMinor: 0 };

beforeEach(() => {
  mockFlag.mockReset().mockImplementation(() => ok(true));
  mockSummary.mockReset().mockImplementation(() => ok(summary));
});

async function show(priceMinor: number) {
  await renderWithI18n(<SeatWalletNote priceMinor={priceMinor} />);
  await act(async () => {});
}

const banner = () => screen.queryByText(/TEST MODE/);

describe('SeatWalletNote', () => {
  it('says test mode, the balance and when the price is set aside', async () => {
    await show(165);
    expect(banner()).toBeOnTheScreen();
    expect(screen.getByText(/\$20\.00 \(test\) available/)).toBeOnTheScreen();
    expect(screen.queryByText(/too low/)).toBeNull();
  });

  it('warns when the balance does not cover the seat', async () => {
    mockSummary.mockImplementation(() => ok({ ...summary, availableMinor: 100 }));
    await show(165);
    expect(screen.getByText('The test wallet balance is too low for this seat.')).toBeOnTheScreen();
  });

  it.each([
    ['paid rides are off', { ...summary, paidRides: false }],
    ['the member has no wallet', { ...summary, eligible: false }],
  ])('says nothing when %s', async (_why, data) => {
    mockSummary.mockImplementation(() => ok(data));
    await show(165);
    expect(banner()).toBeNull();
  });

  it('reads no wallet while the extra is off', async () => {
    mockFlag.mockImplementation(() => ok(false));
    await show(165);
    expect(banner()).toBeNull();
    expect(mockSummary).not.toHaveBeenCalled();
  });

  it('says nothing when the balance cannot be read', async () => {
    mockSummary.mockImplementation(() =>
      Promise.resolve({ data: null, error: { code: 'unknown' } }),
    );
    await show(165);
    expect(banner()).toBeNull();
  });
});
