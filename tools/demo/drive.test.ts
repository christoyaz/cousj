// The emulator drive of DS-07 (drive.ts): the route comes from the seed's own TODAY trip, and the app's own arrival
// detector, fed the fixes at the live task's rate, confirms the arrival. No emulator: adb is faked.
import { describe, expect, it, vi } from 'vitest';
import { read } from '../checks/lib/repo.ts';
import { demoRoute, drive, fixes, parseArgs, type Fix } from './drive.ts';

// The app's detector, imported by a path the type check does not follow: apps/mobile is another TypeScript project.
const detectorPath: string = new URL(
  '../../apps/mobile/src/features/live/arrival-detector.ts',
  import.meta.url,
).pathname;
interface Place {
  latitude: number;
  longitude: number;
}
const { createArrivalDetector } = (await import(detectorPath)) as {
  createArrivalDetector: (target: { center: Place; radiusM: number }) => {
    consider: (fix: Place & Record<string, unknown>, wallMs: number) => unknown;
  };
};
const distanceM = (a: Place, b: Place) =>
  Math.hypot(
    (b.longitude - a.longitude) * 111_320 * Math.cos((a.latitude * Math.PI) / 180),
    (b.latitude - a.latitude) * 111_320,
  );

const demo = read('supabase/seed/demo.json');
const route = demoRoute(demo);
const at = (f: Fix) => ({ latitude: f.lat, longitude: f.lon });
const campus = at({ lat: 33.8653638, lon: 35.5635492, atS: 0 });
const kaslik = at({ lat: 33.9817, lon: 35.6267, atS: 0 });

describe('the DS-07 drive', () => {
  it('runs from Kaslik exit to CST through the seed trip’s own points', () => {
    expect(route).toHaveLength(9);
    expect(route[0]).toEqual({ lat: 33.9817, lon: 35.6267 });
    expect(route.at(-1)).toEqual({ lat: 33.8653638, lon: 35.5635492 });
  });

  const list = fixes(route, { driveS: 20, zoneS: 60 });

  it('gives a fix every second, starts at the pickup and ends inside the campus circle', () => {
    expect(list.map((f) => f.atS)).toEqual(list.map((_, i) => i));
    expect(list).toHaveLength(81);
    expect(distanceM(kaslik, at(list[0] as Fix))).toBeLessThan(5);
    for (const fix of list.slice(21)) expect(distanceM(campus, at(fix))).toBeLessThan(300);
  });

  it.each([0, 3, 7, 9])(
    'makes the app’s detector confirm the arrival within 45 s of entering, sampled every 10 s from second %i',
    (phase) => {
      const detector = createArrivalDetector({ center: campus, radiusM: 300 });
      let confirmedAt: number | undefined;
      for (const fix of list.filter((f) => f.atS % 10 === phase)) {
        const event = detector.consider(
          { ...at(fix), accuracy: 5, speed: null, timestamp: fix.atS * 1000 },
          fix.atS * 1000,
        );
        if (event !== null) confirmedAt ??= fix.atS;
      }
      const entry = list.find((f) => distanceM(campus, at(f)) <= 300)?.atS ?? 0;
      expect(confirmedAt).toBeDefined();
      expect((confirmedAt ?? 999) - entry).toBeLessThanOrEqual(45);
    },
  );

  it('sends each fix to the emulator, longitude first, one a second, after the wait at the pickup', async () => {
    const run = vi.fn<(args: string[]) => void>();
    const waits: number[] = [];
    let ready = false;
    await drive({
      fixes: list.slice(0, 3),
      serial: 'emulator-5554',
      adb: (args) => {
        expect(ready || args.includes('35.626700')).toBe(true);
        run(args);
      },
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
      atPickup: () => {
        ready = true;
        return Promise.resolve();
      },
    });
    expect(run.mock.calls[0]?.[0]).toEqual([
      '-s',
      'emulator-5554',
      'emu',
      'geo',
      'fix',
      '35.626700',
      '33.981700',
    ]);
    // The first call parks the car at the pickup before the wait; then the three fixes.
    expect(run).toHaveBeenCalledTimes(4);
    expect(waits).toEqual([1000, 1000]);
  });

  it('reads its options and refuses anything but an emulator', () => {
    expect(parseArgs([])).toEqual({
      serial: 'emulator-5554',
      driveS: 20,
      zoneS: 90,
      wait: true,
      dryRun: false,
    });
    expect(
      parseArgs(['--serial', 'emulator-5556', '--seconds', '40', '--no-wait', '--dry-run']),
    ).toMatchObject({ serial: 'emulator-5556', driveS: 40, wait: false, dryRun: true });
    for (const bad of [['--serial', 'R58M123'], ['--seconds', '0'], ['--seconds', 'x'], ['--fast']])
      expect(() => parseArgs(bad)).toThrow();
  });
});
