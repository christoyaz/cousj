// Drives Karim's car in the Android emulator for scene DS-07 (docs/presentation/demo-script.md): the seed's TODAY
// trip, Kaslik exit to CST, played with `adb emu geo fix`. It talks to an emulator only, never a phone, and sends
// only the seed's fictitious points.
//
//   node tools/demo/drive.ts [--serial emulator-5554] [--seconds 20] [--no-wait] [--dry-run]
//
// It parks the car at the pickup and waits for Enter (Start trip, then board Maya), drives for --seconds, then
// creeps round the campus until the app's detector has seen enough (04 §6.1: 3 fixes over 30 s, the car moving).
// A drive this short is faster than 55 m/s, so the detected arrival carries the `teleport` flag. Until about 12
// minutes after the departure the server finds an arrival early: the app asks the driver to confirm, and the tap is
// what is recorded. Press Enter only after the departure: an earlier arrival is refused and not sent again.
import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { read } from '../checks/lib/repo.ts';

export interface Point {
  lat: number;
  lon: number;
}
export interface Fix extends Point {
  atS: number;
}
export interface Options {
  serial: string;
  driveS: number;
  zoneS: number;
  wait: boolean;
  dryRun: boolean;
}

interface Seed {
  campuses: Record<string, [number, number]>;
  points: Record<string, [number, number]>;
  trips: { key: string; campus: string; start: string; via: string[] }[];
}

const METRES_PER_DEGREE = 111_320;
/** The circle round the campus in the last part: well inside the 300 m arrival zone, fast enough to keep moving. */
const CREEP_RADIUS_M = 120;
const CREEP_SPEED_MS = 6;

/** The TODAY trip's points in order, its campus last. */
export function demoRoute(demoJson: string): Point[] {
  const seed = JSON.parse(demoJson) as Seed;
  const trip = seed.trips.find((t) => t.key === 'TODAY');
  if (trip === undefined) throw new Error('drive: the seed has no TODAY trip');
  const names = [trip.start, ...trip.via];
  return [...names.map((n) => seed.points[n]), seed.campuses[trip.campus]].map((p, i) => {
    if (p === undefined) throw new Error(`drive: the seed has no point ${names[i] ?? trip.campus}`);
    return { lon: p[0], lat: p[1] };
  });
}

const east = (lat: number) => METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180);
const metres = (a: Point, b: Point) =>
  Math.hypot((b.lon - a.lon) * east(a.lat), (b.lat - a.lat) * METRES_PER_DEGREE);

/** One fix a second: the route at a steady speed over driveS, then zoneS round a circle at the campus. */
export function fixes(route: Point[], { driveS, zoneS }: { driveS: number; zoneS: number }): Fix[] {
  const legs = route.slice(1).map((to, i) => ({ from: route[i] as Point, to }));
  const total = legs.reduce((sum, leg) => sum + metres(leg.from, leg.to), 0);
  const along = (distance: number): Point => {
    let left = distance;
    for (const { from, to } of legs) {
      const length = metres(from, to);
      if (left <= length) {
        const part = length === 0 ? 0 : left / length;
        return {
          lat: from.lat + (to.lat - from.lat) * part,
          lon: from.lon + (to.lon - from.lon) * part,
        };
      }
      left -= length;
    }
    return route.at(-1) as Point;
  };
  const list: Fix[] = [];
  for (let atS = 0; atS <= driveS; atS += 1) list.push({ atS, ...along((total * atS) / driveS) });
  const campus = route.at(-1) as Point;
  for (let s = 1; s <= zoneS; s += 1) {
    const angle = (s * CREEP_SPEED_MS) / CREEP_RADIUS_M;
    list.push({
      atS: driveS + s,
      lat: campus.lat + (CREEP_RADIUS_M * Math.sin(angle)) / METRES_PER_DEGREE,
      lon: campus.lon + (CREEP_RADIUS_M * Math.cos(angle)) / east(campus.lat),
    });
  }
  return list;
}

export async function drive(run: {
  fixes: Fix[];
  serial: string;
  adb: (args: string[]) => void;
  sleep: (ms: number) => Promise<void>;
  atPickup: () => Promise<void>;
}): Promise<void> {
  const send = (p: Point) => {
    run.adb(['-s', run.serial, 'emu', 'geo', 'fix', p.lon.toFixed(6), p.lat.toFixed(6)]);
  };
  const first = run.fixes[0];
  if (first === undefined) return;
  send(first);
  await run.atPickup();
  for (const [i, fix] of run.fixes.entries()) {
    if (i > 0) await run.sleep(1000);
    send(fix);
  }
}

export function parseArgs(args: string[]): Options {
  const options: Options = {
    serial: 'emulator-5554',
    driveS: 20,
    zoneS: 90,
    wait: true,
    dryRun: false,
  };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--no-wait') options.wait = false;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--serial') {
      options.serial = args[(i += 1)] ?? '';
      if (!/^emulator-\d+$/.test(options.serial)) throw new Error('drive: an emulator serial only');
    } else if (arg === '--seconds') {
      options.driveS = Number(args[(i += 1)]);
      if (!Number.isInteger(options.driveS) || options.driveS < 1)
        throw new Error('drive: --seconds takes a whole number of seconds');
    } else throw new Error(`drive: unknown option ${arg ?? ''}`);
  }
  return options;
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const options = parseArgs(process.argv.slice(2));
  const list = fixes(demoRoute(read('supabase/seed/demo.json')), options);
  if (options.dryRun) {
    for (const f of list) console.log(`${String(f.atS)} ${f.lon.toFixed(6)} ${f.lat.toFixed(6)}`);
  } else {
    await drive({
      fixes: list,
      serial: options.serial,
      adb: (args) => {
        execFileSync('adb', args, { stdio: 'ignore' });
      },
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      atPickup: async () => {
        if (!options.wait) return;
        const rl = createInterface({ input: process.stdin, output: process.stdout });
        await rl.question(
          'Car parked at Kaslik exit. Board Maya; once the departure time has passed, press Enter to drive. ',
        );
        rl.close();
      },
    });
    console.log('drive: done');
  }
}
