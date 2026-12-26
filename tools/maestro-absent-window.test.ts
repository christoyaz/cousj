// The absent flow asserts the contest window the driver's sheet shows (05 M39): it must be the one the demo seed
// sets, or the flow fails on the phone only.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8');

describe('e2e/maestro/tripday/absent.yaml', () => {
  it("asserts the demo seed's contest window", () => {
    const seed = JSON.parse(read('supabase/seed/demo-rides.json')) as {
      settings: { 'contest.window': number };
    };
    expect(read('e2e/maestro/tripday/absent.yaml')).toContain(
      `can contest within ${String(seed.settings['contest.window'])} min\\.`,
    );
  });

  // Each attempt of the lane starts from a fresh reset and passes no -e, so one run must do both people's sides.
  it('runs the driver side, then the passenger side, in one core run', () => {
    const text = read('e2e/maestro/tripday/absent.yaml');
    expect(text).toMatch(/^ {2}- core$/m);
    expect(text).not.toContain('DAY_SIDE');
    const passenger = text.indexOf("PERSONA_USERNAME: 'maya.khoury'");
    expect(passenger).toBeGreaterThan(text.indexOf("id: 'tripday.absent.sheet-confirm'"));
    expect(text.slice(passenger)).toContain("visible: '.*Marked absent.*'");
  });
});
