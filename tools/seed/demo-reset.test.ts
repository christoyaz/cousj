// B23 part a3: `pnpm demo:reset --target local`. Local only: staging's reset runs on its host
// (infra/scripts/demo-reset.sh, the student's to run); any other target is refused before anything runs.
import { describe, expect, it } from 'vitest';
import { parseTarget, resetSteps } from './demo-reset.ts';

describe('demo:reset targets (02 §14.2: refuses production)', () => {
  it('accepts local only', () => {
    expect(parseTarget(['--target', 'local'])).toBe('local');
    expect(parseTarget(['--target=local'])).toBe('local');
  });

  it('refuses every other target, and a missing one', () => {
    expect(() => parseTarget(['--target', 'staging'])).toThrow(
      /staging.*infra\/scripts\/demo-reset\.sh/,
    );
    expect(() => parseTarget(['--target', 'production'])).toThrow(/refused/);
    expect(() => parseTarget([])).toThrow(/--target local/);
    expect(() => parseTarget(['--target', 'local', '--target', 'staging'])).toThrow(/one --target/);
    expect(() => parseTarget(['--target', 'local', '--db-url', 'postgres://x'])).toThrow(/unknown/);
  });
});

describe('demo:reset steps', () => {
  it('resets the local database, puts the local settings back, then loads the demo seed', () => {
    const steps = resetSteps('/repo', '/node');
    expect(steps.map((s) => s.label)).toEqual([
      'supabase db reset',
      'auth-gucs',
      'realtime tenant',
    ]);
    expect(steps[0]?.args).toEqual([
      '/repo/node_modules/supabase/dist/supabase.js',
      'db',
      'reset',
      '--local',
    ]);
    for (const step of steps) {
      expect(step.file).toBe('/node');
      expect(step.args.join(' ')).not.toMatch(/--linked|--db-url|staging|production/);
      expect(step.limitMs).toBeGreaterThan(0);
    }
  });
});
