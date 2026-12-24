// The time the library's waits give a slow runner (jest-setup.ts): 5 s, not its own 1 s (PR 841, 24 Dec:
// one stalled runner failed a 1 s wait and threw five queued runs away). Read on Jest's clock, which `waitFor`
// moves itself, so no runner speed counts.
import { waitFor } from '@testing-library/react-native';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('finds a call that comes after 4 s', async () => {
  const call = jest.fn<undefined, []>();
  setTimeout(() => call(), 4_000);
  await waitFor(() => expect(call).toHaveBeenCalled());
});

it('still fails on a call that never comes, after 5 s', async () => {
  const call = jest.fn<undefined, []>();
  const start = Date.now();
  await expect(waitFor(() => expect(call).toHaveBeenCalled())).rejects.toThrow('toHaveBeenCalled');
  expect(Date.now() - start).toBeGreaterThanOrEqual(5_000);
  expect(Date.now() - start).toBeLessThan(6_000);
});
