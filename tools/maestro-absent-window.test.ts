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
});
