// The iPhone pictures of the signed-out screens (work order of 2 Jan 2027, lane 7 step 1).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAllDocuments } from 'yaml';
import { SIGNED_OUT, tourFlow } from './ios-tour.ts';
import { parseArgs } from './ios-sim-run.ts';
import { repoRoot } from '../checks/lib/repo.ts';

const [header, steps] = parseAllDocuments(tourFlow()).map(
  (document) => document.toJS() as unknown,
) as [{ appId: string; tags: string[] }, (Record<string, unknown> | string)[]];
const values = (key: string): unknown[] =>
  steps.flatMap((step) => (typeof step === 'object' && key in step ? [step[key]] : []));

describe('the signed-out screens', () => {
  // The app's own guard (read as text: tools tests do not load the app's files).
  it('are pages a signed-out visitor may stay on', () => {
    const guard = readFileSync(
      join(repoRoot, 'apps/mobile/src/features/boot/boot-href.ts'),
      'utf8',
    );
    for (const { path } of SIGNED_OUT) {
      const allowed = path.startsWith('legal/') ? "startsWith('/legal/')" : `'/${path}'`;
      expect([path, guard.includes(allowed)]).toEqual([path, true]);
    }
  });

  // A link that opened nothing would leave the last screen up and picture it again.
  it('are each waited for by their own heading, a string of the app, before the picture', () => {
    const english = readFileSync(join(repoRoot, 'packages/i18n/en.json'), 'utf8');
    const flow = tourFlow();
    for (const { name, heading } of SIGNED_OUT) {
      expect(english).toContain(`"${heading}"`);
      const wait = flow.indexOf(`visible: '${heading}'`);
      expect([name, wait >= 0 && wait < flow.indexOf(`takeScreenshot: ios-${name}\n`)]).toEqual([
        name,
        true,
      ]);
    }
  });

  it('are each opened by a link and pictured, after the Welcome screen', () => {
    expect(header).toEqual({ appId: 'app.cousj.dev', tags: ['ios-tour'] });
    expect(values('openLink')).toEqual(SIGNED_OUT.map(({ path }) => `cousj-dev://${path}`));
    expect(values('takeScreenshot')).toEqual([
      'ios-welcome',
      ...SIGNED_OUT.map(({ name }) => `ios-${name}`),
    ]);
  });
});

describe('the runner with flows of its own', () => {
  const args = ['--app', 'x.app', '--suite', 'ios-tour'];
  it('takes --flows, and e2e/maestro otherwise', () => {
    expect(parseArgs([...args, '--flows', 'out/tour'])).toMatchObject({ flows: 'out/tour' });
    expect(parseArgs(args)).not.toHaveProperty('flows');
    expect(() => parseArgs([...args, '--flows', 'out/tour', '--variant', 'staging'])).toThrow(
      '--flows',
    );
  });
});
