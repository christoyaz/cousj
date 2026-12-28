// The rest of the iPhone evidence set (DS-12; design 05 §19.2 "A + i"), in runs that each stay under the lane's cap.
// The flows run one at a time, so that each can have its persona.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { workflowFor } from './codemagic-trigger.ts';
import { parse, parseAllDocuments } from 'yaml';
import { RUNS, parseArgs, planDevices, runLane, textEnv, type Deps } from './ios-sim-run.ts';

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

  // Keycloak refuses a second persona in the same browser, so each persona has its own simulator, with its own files.
  it('give each persona a simulator of its own, publish before the search that must find the trip', () => {
    const passes = RUNS['ios-ds12-actions'] ?? [];
    expect(passes.map((pass) => [pass.name, pass.steps.map((step) => step.flow)])).toEqual([
      ['driver', ['arrival/arrived-wrap-up.yaml', 'publish/ios-from-campus.yaml']],
      [
        'passenger',
        ['arrival/arrived-wrap-up.yaml', 'find/ios-from-campus.yaml', 'chat/quick-reply.yaml'],
      ],
    ]);
    expect(passes[0]?.steps.every((step) => step.env === undefined)).toBe(true);
    expect(passes[1]?.steps.every((step) => step.env?.['PERSONA_USERNAME'] === 'maya.khoury')).toBe(
      true,
    );
    expect(passes[1]?.steps[0]?.env?.['ARR_SIDE']).toBe('passenger');
  });

  it('show large text on iPhone 17 and the core on the small one', () => {
    expect(RUNS['ios-ds12-sizes']?.map((pass) => [pass.device, pass.contentSize])).toEqual([
      ['iPhone 17', 'accessibility-large'],
      ['iPhone 17', undefined],
      ['small', undefined],
    ]);
  });

  // `ios-ds12` is a tag on flows, not a run: built as the About run it could never sign in.
  it.each(['ios-ds12', 'ios-ds12-typo'])('%s is no run, so it starts nothing', (suite) => {
    expect(() => workflowFor(suite)).toThrow(/ios-ds12-actions, ios-ds12-sizes/);
  });

  it.each(['ios-ds12-actions', 'ios-ds12-sizes'])('%s starts the signed-in workflow', (suite) => {
    expect(workflowFor(suite)).toBe('ios-sim-signed-in');
  });

  it('tells the flows the text is large on the small device that stands in at the largest size', () => {
    const [small] = planDevices(['small'], {
      identifier: 'r',
      version: '26.5',
      platform: 'iOS',
      isAvailable: true,
      supportedDeviceTypes: [{ name: 'iPhone 16e', identifier: 't16e' }],
    });
    expect(textEnv(small?.contentSize, { PERSONA_USERNAME: 'a' })).toEqual({
      PERSONA_USERNAME: 'a',
      LARGE_TEXT: 'yes',
    });
    expect(textEnv(undefined, undefined)).toBeUndefined();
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
    expect(calls).toHaveLength(
      (RUNS['ios-ds12-sizes'] ?? []).reduce((count, pass) => count + pass.steps.length, 0),
    );
    const flow = (args: string[]): string => (args[3] ?? '').replaceAll('\\', '/');
    expect(flow(calls[0] ?? [])).toBe('flows/a11y/font-scale-2.yaml');
    expect(calls[0]).toContain('LARGE_TEXT=yes');
    // Maestro 2.11 writes a flow's screenshots in its debug folder: one per flow, under the artifacts.
    const folders = calls.map((args) => args[args.indexOf('--debug-output') + 1] ?? '');
    expect(folders.every((folder) => folder.startsWith('out/ios/debug/'))).toBe(true);
    expect(new Set(folders).size).toBe(calls.length);
    for (const args of calls) expect(args).toContain('--flatten-debug-output');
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

  // Run 2 (issue #74): the keyboard covered the password field at the usual size, and the password was typed
  // after the username, where the run's pictures showed it.
  it('leave the username field and check it before the password is typed on iOS', () => {
    const flow = parseAllDocuments(read('common/sign-in.yaml'))[1]?.toJS() as unknown[];
    const text = JSON.stringify(flow);
    const commands = (
      flow as { runFlow?: { when?: Record<string, unknown>; commands?: unknown[] } }[]
    ).find((step) => JSON.stringify(step).includes('"inputText":"qz"'))?.runFlow;
    expect(commands?.when).toEqual({ platform: 'iOS' });
    const user =
      "typeof PERSONA_USERNAME !== 'undefined' && PERSONA_USERNAME || typeof MAESTRO_PERSONA_USERNAME !== 'undefined' && MAESTRO_PERSONA_USERNAME || 'karim.haddad'";
    expect(commands?.commands).toEqual([
      { evalScript: '${output.passwordReached = false}' },
      // Held in a variable: the selector check reads a username written in a selector as text of the app.
      { evalScript: `\${output.username = ${user}}` },
      {
        runFlow: {
          when: { visible: 'Done' },
          commands: [
            { tapOn: 'Done' },
            { tapOn: 'Password' },
            { evalScript: '${output.passwordReached = true}' },
          ],
        },
      },
      {
        runFlow: {
          when: { true: '${!output.passwordReached}', visible: 'Next' },
          commands: [{ tapOn: 'Next' }, { evalScript: '${output.passwordReached = true}' }],
        },
      },
      // Neither button under those names: the plain tap, which the probe below still guards.
      {
        runFlow: {
          when: { true: '${!output.passwordReached}' },
          commands: [{ tapOn: 'Password' }],
        },
      },
      // The probe: were the username field still the one typed into, it would no longer read the username.
      { inputText: 'qz' },
      { assertVisible: '${output.username}' },
      { assertNotVisible: "${output.username + 'qz.*'}" },
      { eraseText: 10 },
    ]);
    // The password comes after that block, and nowhere before it.
    expect(text.indexOf('"inputText":"qz"')).toBeLessThan(
      text.indexOf('|| MAESTRO_PERSONA_PASSWORD}'),
    );
    expect(text.match(/\|\| MAESTRO_PERSONA_PASSWORD\}/g)).toHaveLength(1);
  });

  it('tap the password field by name on Android, after scrolling to it', () => {
    expect(read('common/sign-in.yaml')).toMatch(
      /platform: Android\n\s+commands:\n\s+- scrollUntilVisible:\n\s+element: 'Password'\n\s+direction: DOWN\n\s+- tapOn: 'Password'/,
    );
  });

  it('scroll to what large text pushes off the screen', () => {
    for (const [file, id] of [
      ['common/sign-in.yaml', 'welcome.signIn'],
      ['common/sign-in.yaml', 'home.howItWorks.gotIt'],
      ['common/open-pin-picker.yaml', 'find.campus.'],
    ] as const) {
      expect(read(file)).toMatch(
        new RegExp(`scrollUntilVisible:\\n\\s+element:\\n\\s+id: ["']${id.replaceAll('.', '\\.')}`),
      );
    }
  });

  it('collect the screenshots only from the debug folders, whose logs may hold the password', () => {
    const yaml = readFileSync(join(repoRoot, 'codemagic.yaml'), 'utf8');
    expect(yaml).toContain('- out/ios/debug/**/*.png');
    // The whole list: a wider pattern added later would take Maestro's logs with it.
    const signedIn = (parse(yaml) as { workflows: Record<string, { artifacts?: string[] }> })
      .workflows['ios-sim-signed-in'];
    expect(signedIn?.artifacts).toEqual([
      'out/ios/*.mp4',
      'out/ios/*.png',
      'out/ios/*.json',
      'out/junit-*.xml',
      'out/ios/debug/**/*.png',
      'out/ios/*.ips',
      'out/ios/*.crash',
      'apps/mobile/ios/build/Build/Products/Release-iphonesimulator/*.app',
    ]);
    expect(yaml).not.toMatch(/- out\/ios\/debug\/\*\*\/\*(?!\.png)/);
    expect(yaml).not.toContain("- '*.png'");
  });

  // My trips shows a trip's status as "Open": on Android the unguarded tap would open that trip.
  it('tap "Open" on iOS only, in every flow', () => {
    const root = join(repoRoot, 'e2e/maestro');
    const loose = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.yaml'))
      .flatMap((file) => {
        const text = read(file);
        const taps = text.match(/tapOn: 'Open'$/gm)?.length ?? 0;
        const guarded =
          text.match(/platform: iOS\n\s+visible: 'Open'\n\s+commands:\n\s+- tapOn: 'Open'$/gm)
            ?.length ?? 0;
        return taps === guarded ? [] : [file];
      });
    expect(loose).toEqual([]);
  });

  it('answer "Open in" after the passenger’s link', () => {
    expect(read('arrival/arrived-wrap-up.yaml')).toContain("- tapOn: 'Open'");
  });
});

describe('demo scene DS-12', () => {
  // The scene is the iPhone set: what a run of the iOS lane plays (the DS-12 runs, the signed-in tag and About).
  it('is tagged on every flow the iOS lane plays', () => {
    const played = [
      ...new Set([
        ...Object.values(RUNS).flatMap((passes) =>
          passes.flatMap((pass) => pass.steps.map((step) => step.flow)),
        ),
        'ios-about.yaml',
        'map/sheet-heights.yaml',
        'trips/trip-page.yaml',
      ]),
    ];
    expect(played.filter((flow) => !/^ {2}- scene:DS-12$/m.test(read(flow)))).toEqual([]);
  });
});
