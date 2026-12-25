// The campus sweep on the emulator (09 §4.5, §4.8; B47): find-01 once per active campus, each with the values its
// own seeded trip gives.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import {
  parseSweepRows,
  SWEEP_FLOW,
  sweepEnv,
  sweepFlows,
  splitSweepFile,
} from './campus-sweep.ts';

const row = {
  campus: 'CZB-TAA',
  trip: 'a2800000-0000-4000-8000-000000000001',
  driver: 'Marc Najjar',
  day: '2026-12-29',
  time: '07:55',
  place: 'Saida, Elia square (north)',
  verified: false,
};
const now = new Date('2026-12-25T10:00:00Z');

describe('sweepEnv: what find-01 is told for one campus', () => {
  it('names the campus, the day chip, the arrival time, the driver and the common spot', () => {
    expect(sweepEnv(row, now)).toEqual({
      PERSONA_USERNAME: 'rana.nassar',
      CAMPUS_CODE: 'CZB-TAA',
      SEARCH_DAY: 'Tue,? 29 Dec',
      SEARCH_HOUR: '07',
      SEARCH_MINUTE: '55',
      DRIVER_NAME: 'Marc Najjar',
      // A Maestro selector is a regex.
      PIN_PLACE: 'Saida, Elia square \\(north\\)',
      DRIVER_VERIFIED: 'no',
    });
  });

  it('calls the first day after today in Beirut "Tomorrow", and says a driver is verified', () => {
    const env = sweepEnv(
      { ...row, day: '2026-12-26', verified: true },
      new Date('2026-12-24T23:00:00Z'),
    );
    expect([env['SEARCH_DAY'], env['DRIVER_VERIFIED']]).toEqual(['Tomorrow', 'yes']);
  });

  it('refuses a campus with no trip to find, by name, so the sweep is red', () => {
    const empty = { ...row, trip: null, driver: null, day: null, time: null, place: null };
    expect(() => sweepEnv(empty, now)).toThrow(/CZB-TAA has no trip/);
  });

  it('refuses a trip whose start is no common spot', () => {
    expect(() => sweepEnv({ ...row, place: null }, now)).toThrow(/CZB-TAA.*common spot/);
  });
});

describe('parseSweepRows and sweepFlows', () => {
  it('reads one row for each campus', () => {
    expect(parseSweepRows(JSON.stringify([row]))).toEqual([row]);
  });

  it('refuses no campus at all, and a code that is not one', () => {
    expect(() => parseSweepRows('[]')).toThrow(/no active campus/);
    expect(() => parseSweepRows(JSON.stringify([{ ...row, campus: 'a b' }]))).toThrow(/code/);
  });

  it('gives one find-01 per campus, tagged sweep, and reads the campus back from its name', () => {
    expect(sweepFlows([row, { ...row, campus: 'CST' }])).toEqual(
      ['CZB-TAA', 'CST'].map((code) => ({
        file: `find/search-request.yaml#${code}`,
        tags: ['sweep'],
      })),
    );
    expect(splitSweepFile('find/search-request.yaml#CST')).toEqual({
      path: 'find/search-request.yaml',
      campus: 'CST',
    });
    expect(splitSweepFile('auth/sign-in.yaml')).toEqual({ path: 'auth/sign-in.yaml' });
  });
});

// What the flow does with them. Without PIN_PLACE and DRIVER_VERIFIED it runs as before (CST, Karim).
describe('find-01 takes the sweep’s common spot and the driver’s mark', () => {
  const flow = readFileSync(join(repoRoot, 'e2e/maestro', SWEEP_FLOW), 'utf8');

  it('picks the named common spot when given, else taps the map', () => {
    expect(flow).toContain("tapOn: '${PIN_PLACE}'");
    expect(flow).toContain("point: '50%,30%'");
  });

  it('asks for the earned mark only of a driver who has one, and for no mark otherwise', () => {
    expect(flow).toContain("DRIVER_VERIFIED == 'no'");
    expect(flow).toContain("DRIVER_VERIFIED != 'no'");
  });
});
