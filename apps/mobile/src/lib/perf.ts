// 05 §16's timing marks (B49): one line in the device log for a phone session to read (`adb logcat`, tag
// ReactNativeJS). A line holds a fixed name and, for a duration, whole milliseconds: never anything about a member,
// a place or a search. Written in development, e2e and staging builds only; a production build writes nothing.
import Constants from 'expo-constants';

/** `home_ready` has no duration: the cold start is measured from `am start` to this line. */
export type PerfMark = 'home_ready' | 'search_results' | 'pin_ready';

const MARKED = new Set<unknown>(['development', 'e2e', 'staging']);

/** The clock the durations are taken from. */
export const perfNow = (): number => performance.now();

export function perfMark(name: PerfMark, ms?: number): void {
  if (!MARKED.has(Constants.expoConfig?.extra?.['appEnv'])) return;
  // eslint-disable-next-line no-console -- the one line the app writes to the device log, for a phone session
  console.info(`[perf] ${name}${ms === undefined ? '' : ` ${String(Math.round(ms))}`}`);
}
