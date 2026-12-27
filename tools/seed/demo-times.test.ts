// Demo scenes DS-02 to DS-04 and DS-09: the seeded drives keep their promises on the real routes. The free-flow
// seconds of each drive are staging's route server's, read on Sun 27 Dec 2026 17:30 UTC (graph 20261226; DECISIONS
// in docs/notes/b15-demo-times.md). A leg ends at its stop; a leading 0 is Maya's pickup at the start. The factors are the golden ETA settings.
import { describe, expect, it } from 'vitest';
import {
  planStopTimes,
  type EtaSettings,
  type StopKind,
} from '../../supabase/functions/_shared/eta-model.ts';
import { read } from '../checks/lib/repo.ts';
import { seriesPlan } from './seed-series.ts';
import { beirutClock, demoPlan } from './seed.ts';

const golden = (
  JSON.parse(read('packages/test-fixtures/golden/eta.json')) as {
    settings: {
      'eta.tod_factors': EtaSettings['factors'];
      'eta.long_leg_slice_s': number;
      'trip.pickup_dwell_s': number;
    };
  }
).settings;
const settings: EtaSettings = {
  factors: golden['eta.tod_factors'],
  sliceS: golden['eta.long_leg_slice_s'],
  dwellS: golden['trip.pickup_dwell_s'],
  isHoliday: () => false,
};

/** At least this long between the planned arrival and the promise. */
const SPARE_S = 180;

/** Seconds left before `promise` when a car leaves at `leave` (Beirut clock times) on a winter Monday. */
function spare(leave: string, promise: string, legs: number[]): number {
  const at = (time: string): Date => new Date(`2027-01-11T${time}:00+02:00`);
  const kinds = legs.map((_, i): StopKind => (i === legs.length - 1 ? 'destination' : 'pickup'));
  const arrivals = planStopTimes(
    legs,
    at(leave),
    kinds,
    legs.map(() => null),
    settings,
  );
  return (at(promise).getTime() - (arrivals.at(-1)?.getTime() ?? Infinity)) / 1000;
}

const plan = demoPlan(new Date('2027-01-06T08:00:00Z'));
function seeded(key: string): { leave: string; promise: string } {
  const t = plan.trips.find((x) => x.key === key);
  if (t?.latestArrivalAt == null) throw new Error(`no promised trip ${key}`);
  return { leave: beirutClock(t.departureAt).time, promise: beirutClock(t.latestArrivalAt).time };
}
const s1 = seriesPlan(plan, new Date('2027-01-06T08:00:00Z')).find((s) => s.key === 'S1');
const monday = { leave: s1?.time ?? '', promise: s1?.latest ?? '' };

const DRIVES: [string, { leave: string; promise: string }, number[]][] = [
  ["Karim's Monday, Maya at his start (DS-02, DS-04)", monday, [0, 1339]],
  ['T1 with Léa (DS-04)', seeded('T1'), [0, 264, 1330]],
  ['T1 with Jad (DS-04)', seeded('T1'), [0, 659, 928]],
  ['T1 with both (DS-04)', seeded('T1'), [0, 264, 650, 928]],
  ['the other driver, with Maya (DS-03)', seeded('FIND01'), [520, 1339]],
  ["Karim's Monday after the edit of DS-09", { leave: '07:30', promise: '08:15' }, [0, 1339]],
];

describe('the demo drives on the real routes', () => {
  it.each(DRIVES)('%s keeps its promise with 3 minutes to spare', (_, times, legs) => {
    expect(spare(times.leave, times.promise, legs)).toBeGreaterThanOrEqual(SPARE_S);
  });

  it('publishes live in the chain run the same Monday times as the series (DS-02)', () => {
    const flow = read('e2e/maestro/demo/core-scenes.yaml');
    expect(flow).toContain(`Leave ${monday.leave} · at CST by ${monday.promise}`);
    expect(flow).toContain(`to CST ${monday.leave}`);
  });
});
