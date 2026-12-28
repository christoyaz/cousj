// B23 part a3: `pnpm demo:reset --target local`. Local only: staging's reset runs on its host
// (infra/scripts/demo-reset.sh, the student's to run); any other target is refused before anything runs.
import { describe, expect, it } from 'vitest';
import { LEGAL_TEXTS_SQL, parseAgo, parseTarget, parseTodayIn, resetSteps } from './demo-reset.ts';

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

// A new member cannot finish the first run without a current charter and privacy notice, and a local database's
// migrations publish none (nothing sets app.env there).
describe('demo:reset legal texts', () => {
  it('says it runs locally for its own session only, then publishes the texts in their order', () => {
    expect(LEGAL_TEXTS_SQL.trim().split('\n')).toEqual([
      "set app.env = 'local';",
      'select private.publish_demo_legal_texts();',
      'select private.publish_demo_privacy_v2();',
      'select private.publish_demo_privacy_v3();',
      'select private.publish_demo_privacy_v4();',
      'select private.publish_demo_privacy_v5();',
      'select private.publish_demo_privacy_v6();',
    ]);
  });
});

// day-05 (05 §19.2; demo scene DS-10): the seed's TODAY trip must be past its promise, so the demo is dated back.
describe('demo:reset --ago', () => {
  it('is 0 without it, and the minutes given with it, beside the target', () => {
    expect(parseAgo(['--target', 'local'])).toBe(0);
    expect(parseAgo(['--target', 'local', '--ago', '53'])).toBe(53);
    expect(parseTarget(['--target', 'local', '--ago', '53'])).toBe('local');
  });

  it.each(['', 'soon', '-5', '1.5', '721'])('refuses --ago %s', (value) => {
    expect(() => parseAgo(['--target', 'local', '--ago', value])).toThrow(/--ago takes/);
    expect(() => parseTarget(['--target', 'local', '--ago', value])).toThrow(/--ago takes/);
  });

  it('refuses a second --ago, as it refuses a second --target', () => {
    expect(() => parseTarget(['--target', 'local', '--ago', '53', '--ago', 'junk'])).toThrow(
      /one --ago/,
    );
  });

  it('does not loosen the target: no other target takes it', () => {
    expect(() => parseTarget(['--target', 'staging', '--ago', '53'])).toThrow(/staging/);
    expect(() => parseTarget(['--ago', '53'])).toThrow(/--target local/);
  });
});

describe("--today-in: when today's trip leaves (the phone flows need it soon)", () => {
  it('is left to the seed without it, and read as whole seconds', () => {
    expect(parseTodayIn(['--target', 'local'])).toBeUndefined();
    expect(parseTodayIn(['--target', 'local', '--today-in', '220'])).toBe(220);
    expect(parseTarget(['--today-in', '220', '--target', 'local'])).toBe('local');
  });

  it.each([['x'], [''], ['-1'], ['86400']])('refuses %s', (value) => {
    expect(() => parseTodayIn(['--today-in', value])).toThrow(/--today-in/);
  });
});
