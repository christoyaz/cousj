// Whether the driver's cancel may say passengers are refunded (05 M31; X6).
import type * as ApiClient from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import { usePaidRides } from '../usePaidRides';

const mockFlag = jest.fn();
const mockSummary = jest.fn();
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<typeof ApiClient>('@cousj/api-client'),
  getFeatureFlag: (...args: unknown[]) => mockFlag(...args) as unknown,
  getWalletSummary: (...args: unknown[]) => mockSummary(...args) as unknown,
}));

const ok = (data: unknown) => Promise.resolve({ data, error: null });
const summary = { eligible: true, paidRides: true, availableMinor: 2000, heldMinor: 0 };

beforeEach(() => {
  mockFlag.mockReset().mockImplementation(() => ok(true));
  mockSummary.mockReset().mockImplementation(() => ok(summary));
});

async function read() {
  const { result } = await renderHook(() => usePaidRides());
  await act(async () => {});
  return result.current;
}

describe('usePaidRides', () => {
  it('is true for a member with a wallet while paid rides are on', async () => {
    expect(await read()).toBe(true);
  });

  it.each([
    ['paid rides are off', { ...summary, paidRides: false }],
    ['there is no wallet', { ...summary, eligible: false }],
  ])('is false when %s', async (_why, data) => {
    mockSummary.mockImplementation(() => ok(data));
    expect(await read()).toBe(false);
  });

  it('is false with the extra off, and reads no wallet', async () => {
    mockFlag.mockImplementation(() => ok(false));
    expect(await read()).toBe(false);
    expect(mockSummary).not.toHaveBeenCalled();
  });
});
