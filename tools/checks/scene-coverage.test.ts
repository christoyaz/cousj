// The scene-coverage check (design 09 §4.12; demo script OQ-DS-2): every core scene has a test, and the ones still
// missing are listed by name, so the list only gets shorter.
import { describe, expect, it } from 'vitest';
import { coverage, problems, repoInputs, type Inputs } from './scene-coverage.ts';

const script = `# x
### DS-01 · Sign in
### DS-08 · A report
### DS-09 · Edits
### DS-X1-1 · An extra
`;
const flow = (scene: string) => `appId: a\ntags:\n  - core\n  - scene:${scene}\n---\n- launchApp\n`;
const inputs = (over: Partial<Inputs> = {}): Inputs => ({
  script,
  flows: { 'e2e/maestro/a.yaml': flow('DS-01'), 'e2e/maestro/b.yaml': flow('DS-08') },
  specs: ['apps/console/e2e/moderation.spec.ts'],
  knownMissing: { 'DS-09 app': 'no flow yet' },
  ...over,
});

describe('scene coverage', () => {
  it('reads the core scenes of the script, not the extras', () => {
    expect(coverage(inputs()).map((s) => s.id)).toEqual([
      'DS-01 app',
      'DS-08 app',
      'DS-08 console',
      'DS-09 app',
    ]);
  });

  it('passes when every scene has its test or is listed as missing', () => {
    expect(problems(inputs())).toEqual([]);
  });

  it('names a scene with no flow', () => {
    expect(problems(inputs({ knownMissing: {} }))).toEqual(['DS-09 app has no test']);
  });

  it('wants the console spec of a console scene', () => {
    expect(problems(inputs({ specs: [] }))).toEqual(['DS-08 console has no test']);
  });

  it('does not read a scene tag below the header or in a comment', () => {
    const late = `appId: a\ntags:\n  - core\n# - scene:DS-09\n---\n- scene:DS-09\n`;
    expect(
      problems(
        inputs({ flows: { ...inputs().flows, 'e2e/maestro/c.yaml': late }, knownMissing: {} }),
      ),
    ).toEqual(['DS-09 app has no test']);
  });

  it('refuses a listed scene that now has its test, and one the script does not hold', () => {
    expect(
      problems(inputs({ knownMissing: { 'DS-09 app': 'x', 'DS-01 app': 'x', 'DS-77 app': 'x' } })),
    ).toEqual([
      'DS-01 app has a test now: take it off the missing list',
      'DS-77 app is listed as missing but the script has no such scene',
    ]);
  });

  it('refuses a tag that names no scene', () => {
    expect(
      problems(inputs({ flows: { ...inputs().flows, 'e2e/maestro/d.yaml': flow('DS-19') } })),
    ).toEqual(['e2e/maestro/d.yaml is tagged scene:DS-19, which the script does not hold']);
  });

  it('passes on this repository', () => {
    expect(problems(repoInputs())).toEqual([]);
  });
});
