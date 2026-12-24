// The rest of the iPhone evidence set (DS-12; design 05 §19.2 "A + i"), in runs that each stay under the lane's cap.
// The flows run one at a time, so that each can have its persona.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { workflowFor } from './codemagic-trigger.ts';
import { RUNS, parseArgs, runLane, type Deps } from './ios-sim-run.ts';

const read = (path: string): string => readFileSync(join(repoRoot, 'e2e/maestro', path), 'utf8');
const steps = Object.values(RUNS).flatMap((passes) => passes.flatMap((pass) => pass.steps));

describe('the DS-12 runs', () => {
  it('film every flow of the set that the signed-in suite does not', () => {
    expect([...new Set(steps.map((step) => step.flow))].sort()).toEqual([
      'a11y/font-scale-2.yaml',
      'arrival/arrived-wrap-up.yaml',
      'auth/sign-in.yaml',
      'chat/quick-reply.yaml',
      'find/ios-from-campus.yaml',
      'home/where-to-campus.yaml',
      'pins/no-permission-no-drag.yaml',
      'publish/ios-from-campus.yaml',
    ]);
    for (const step of steps)
      expect(existsSync(join(repoRoot, 'e2e/maestro', step.flow))).toBe(true);
  });

  it('publish before the search that must find the trip, each as its persona', () => {
    const flows = RUNS['ios-ds12-actions']?.[0]?.steps ?? [];
    const at = (name: string): number => flows.findIndex((step) => step.flow === name);
    expect(at('publish/ios-from-campus.yaml')).toBeGreaterThanOrEqual(0);
    expect(at('find/ios-from-campus.yaml')).toBeGreaterThan(at('publish/ios-from-campus.yaml'));
    expect(flows[at('find/ios-from-campus.yaml')]?.env).toEqual({
      PERSONA_USERNAME: 'maya.khoury',
    });
    expect(flows[at('chat/quick-reply.yaml')]?.env).toEqual({ PERSONA_USERNAME: 'maya.khoury' });
    expect(flows.filter((step) => step.flow === 'arrival/arrived-wrap-up.yaml')).toEqual([
      { flow: 'arrival/arrived-wrap-up.yaml' },
      {
        flow: 'arrival/arrived-wrap-up.yaml',
        env: { PERSONA_USERNAME: 'maya.khoury', ARR_SIDE: 'passenger' },
      },
    ]);
  });

  it('show large text on iPhone 17 and the core on the small one', () => {
    expect(RUNS['ios-ds12-sizes']?.map((pass) => [pass.device, pass.contentSize])).toEqual([
      ['iPhone 17', 'accessibility-large'],
      ['iPhone 17', undefined],
      ['small', undefined],
    ]);
  });

  it.each(['ios-ds12-actions', 'ios-ds12-sizes'])('%s starts the signed-in workflow', (suite) => {
    expect(workflowFor(suite)).toBe('ios-sim-signed-in');
  });

  it('runs one flow per call on the pass’s simulator, with its values, and fails when one fails', async () => {
    const calls: string[][] = [];
    const simctl: string[] = [];
    const deps: Deps = {
      run(command, args) {
        if (command === 'xcrun') {
          simctl.push(args.join(' '));
          if (args.includes('runtimes')) {
            return {
              status: 0,
              stderr: '',
              stdout: JSON.stringify({
                runtimes: [
                  {
                    identifier: 'r',
                    version: '26.5',
                    platform: 'iOS',
                    isAvailable: true,
                    supportedDeviceTypes: [
                      { name: 'iPhone 17', identifier: 't17' },
                      { name: 'iPhone SE (3rd generation)', identifier: 'tse' },
                    ],
                  },
                ],
              }),
            };
          }
          if (args[1] === 'create') return { status: 0, stderr: '', stdout: 'UDID' };
          if (args[1] === 'ui' && args.length === 4) {
            const set = simctl.findLast((line) => /^simctl ui UDID content_size \S/.test(line));
            return { status: 0, stderr: '', stdout: set?.split(' ').at(-1) ?? 'large' };
          }
          return { status: 0, stderr: '', stdout: '' };
        }
        calls.push(args);
        return { status: calls.length === 2 ? 1 : 0, stderr: '', stdout: '' };
      },
      record: () => ({ stop: () => Promise.resolve() }),
      exists: () => true,
      list: () => [],
      writeFile: () => undefined,
      log: () => undefined,
      flows: 'flows',
    };
    const options = parseArgs([
      '--app',
      'x.app',
      '--suite',
      'ios-ds12-sizes',
      '--variant',
      'staging',
    ]);
    if (options.mode !== 'run') throw new Error('not a run');
    expect(await runLane(options, 'abc1234', deps)).toBe(1);
    expect(calls).toHaveLength(steps.length - (RUNS['ios-ds12-actions']?.[0]?.steps.length ?? 0));
    const flow = (args: string[]): string => (args[3] ?? '').replaceAll('\\', '/');
    expect(flow(calls[0] ?? [])).toBe('flows/a11y/font-scale-2.yaml');
    expect(calls[0]).not.toContain('--include-tags');
    expect(simctl).toContain('simctl ui UDID content_size accessibility-large');
    expect(new Set(calls.map((args) => args[args.indexOf('--output') + 1])).size).toBe(
      calls.length,
    );
  });
});

describe('the iPhone flows', () => {
  // The iOS wheels take only the time they show, so both go from the campus, which asks for one time.
  it.each(['publish/ios-from-campus.yaml', 'find/ios-from-campus.yaml'])(
    '%s goes from the campus tomorrow at the shown time',
    (file) => {
      const flow = read(file);
      expect(flow).toContain("visible: 'Swap the direction: from .*'");
      expect(flow).toContain("- tapOn: 'Tomorrow'");
      expect(flow).not.toContain('set-time.yaml');
    },
  );

  it('close the keyboard before the password on iOS', () => {
    expect(read('common/sign-in.yaml')).toMatch(
      /platform: iOS\n\s+visible: 'Done'\n\s+commands:\n\s+- tapOn: 'Done'\n- tapOn: 'Password'/,
    );
  });
});
