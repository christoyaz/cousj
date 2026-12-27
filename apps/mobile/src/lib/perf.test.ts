// 05 §16's timing marks: one line in the device log, a name and whole milliseconds, never in production.
import { perfMark, perfNow, perfSubmitted, perfTakeSubmitted } from './perf';

let mockAppEnv: unknown;
jest.mock('expo-constants', () => ({
  get expoConfig() {
    return { extra: { appEnv: mockAppEnv } };
  },
}));

const log = jest.spyOn(console, 'info').mockImplementation(() => undefined);

afterEach(() => log.mockClear());

it.each(['development', 'e2e', 'staging'])('writes the mark in a %s build', (appEnv) => {
  mockAppEnv = appEnv;
  perfMark('home_ready');
  perfMark('search_results', 812.6);
  expect(log.mock.calls).toEqual([['[perf] home_ready'], ['[perf] search_results 813']]);
});

it.each(['production', undefined, 'other'])('writes nothing in a %s build', (appEnv) => {
  mockAppEnv = appEnv;
  perfMark('pin_ready', 10);
  expect(log).not.toHaveBeenCalled();
});

it('has a clock that only goes forward', () => {
  const first = perfNow();
  expect(perfNow()).toBeGreaterThanOrEqual(first);
});

it('gives the moment a search was sent, once', () => {
  expect(perfTakeSubmitted()).toBeUndefined();
  const before = perfNow();
  perfSubmitted();
  expect(perfTakeSubmitted()).toBeGreaterThanOrEqual(before);
  expect(perfTakeSubmitted()).toBeUndefined();
});
