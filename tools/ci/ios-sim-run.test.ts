// The iOS simulator lane's runner (design 09 §5.5; B06; ADR 0003). The runner needs macOS and Xcode, so its
// logic is tested here with a fake simctl and a fake Maestro; the first real run is the Codemagic lane's.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  LARGEST_TEXT,
  MAESTRO,
  type Deps,
  type MaestroIo,
  type Runtime,
  artefacts,
  checkPrivacyManifest,
  checkXcode,
  findApp,
  installMaestro,
  maestroArgs,
  maestroEnv,
  parseArgs,
  pickRuntime,
  planDevices,
  runLane,
  shortSha,
  slug,
  verifySha256,
} from './ios-sim-run.ts';

const repoFile = (path: string): string =>
  readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');

const SE = { name: 'iPhone SE (3rd generation)', identifier: 'type.se3' };
const E16 = { name: 'iPhone 16e', identifier: 'type.16e' };
const P17 = { name: 'iPhone 17', identifier: 'type.17' };

const runtime = (version: string, types = [P17, SE, E16], available = true): Runtime => ({
  identifier: `com.apple.CoreSimulator.SimRuntime.iOS-${version.replace(/\./g, '-')}`,
  version,
  platform: 'iOS',
  isAvailable: available,
  supportedDeviceTypes: types,
});

const runtimesJson = (...runtimes: Runtime[]): string => JSON.stringify({ runtimes });

describe('parseArgs', () => {
  it('reads the command of codemagic.yaml, with its defaults', () => {
    expect(
      parseArgs([
        '--app',
        'apps/mobile/ios/build/Build/Products/Release-iphonesimulator',
        '--suite',
        'ios-evidence',
        '--devices',
        'iPhone 17, small',
        '--record',
        '--junit',
        'out/junit.xml',
      ]),
    ).toEqual({
      mode: 'run',
      app: 'apps/mobile/ios/build/Build/Products/Release-iphonesimulator',
      suite: 'ios-evidence',
      devices: ['iPhone 17', 'small'],
      record: true,
      junit: 'out/junit.xml',
      runtime: '26.5',
      out: 'out/ios',
    });
    expect(parseArgs(['--app', 'x.app', '--suite', 'launch'])).toMatchObject({
      devices: ['iPhone 17', 'small'],
      record: false,
      junit: 'out/junit.xml',
      runtime: '26.5',
    });
    expect(parseArgs(['--app', 'x.app', '--suite', 'launch', '--runtime', '18'])).toMatchObject({
      runtime: '18',
    });
  });

  it('reads the Xcode assertion', () => {
    expect(parseArgs(['--check-xcode', '26.6'])).toEqual({ mode: 'check-xcode', xcode: '26.6' });
  });

  it.each([
    [['--check-xcode', 'latest'], 'the Xcode version must be x.y or x.y.z'],
    [['--check-xcode'], 'the Xcode version must be x.y or x.y.z'],
    [['--suite', 'launch'], 'name the app with --app'],
    [['--app', 'x.app'], 'name the suite'],
    [['--app', 'x.app', '--suite', 'Bad Suite'], 'name the suite'],
    [['--app', 'x.app', '--suite', 'launch', '--devices', ' , '], 'name at least one device'],
    [['--app', 'x.app', '--suite', 'launch', '--runtime', 'new'], 'the runtime must be x or x.y'],
    [['--app', 'x.app', '--suite', 'launch', '--junit', 'out/junit'], '--junit must end in .xml'],
    [['--app', 'x.app', '--suite', 'launch', '--video'], 'unknown argument --video'],
  ])('refuses %j', (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(message);
  });
});

describe('checkXcode (the Xcode assertion of ADR 0003)', () => {
  it('accepts the asked version and its patch releases', () => {
    expect(checkXcode('Xcode 26.6\nBuild version 17F42\n', '26.6')).toBeNull();
    expect(checkXcode('Xcode 26.6.1\nBuild version 17F50\n', '26.6')).toBeNull();
  });

  it('names the selected version when it is another one', () => {
    expect(checkXcode('Xcode 26.4\nBuild version 17E1\n', '26.6')).toBe(
      'ios-sim-run: Xcode 26.4 is selected, ADR 0003 asks for Xcode 26.6',
    );
    expect(checkXcode('Xcode 26.60\n', '26.6')).toContain('Xcode 26.60 is selected');
    expect(checkXcode('xcodebuild: error: no developer directory\n', '26.6')).toBe(
      'ios-sim-run: xcodebuild -version did not name an Xcode version',
    );
  });
});

describe('findApp', () => {
  const list = (entries: string[]) => (): string[] => entries;

  it('takes a .app path as it is, or the one .app of a folder', () => {
    expect(findApp('build/CoUSJE2E.app', list([]))).toBe('build/CoUSJE2E.app');
    expect(findApp('build', list(['CoUSJE2E.app', 'CoUSJE2E.swiftmodule']))).toBe(
      'build/CoUSJE2E.app',
    );
  });

  it('refuses a folder with no .app or with several', () => {
    expect(() => findApp('build', list(['x.swiftmodule']))).toThrow('no .app in build');
    expect(() => findApp('build', list(['A.app', 'B.app']))).toThrow('2 .app bundles in build');
  });
});

describe('checkPrivacyManifest (S0-144: the built .app carries PrivacyInfo.xcprivacy)', () => {
  it('passes when the manifest is at the root of the bundle', () => {
    const seen: string[] = [];
    expect(
      checkPrivacyManifest('build/CoUSJE2E.app', (path) => {
        seen.push(path);
        return true;
      }),
    ).toBeNull();
    expect(seen).toEqual(['build/CoUSJE2E.app/PrivacyInfo.xcprivacy']);
  });

  it('fails the run when it is missing', () => {
    expect(checkPrivacyManifest('build/CoUSJE2E.app', () => false)).toBe(
      'ios-sim-run: build/CoUSJE2E.app has no PrivacyInfo.xcprivacy (05 §18.2, ADR 0006)',
    );
  });
});

describe('pickRuntime', () => {
  it('takes the asked iOS runtime, a patch release included', () => {
    expect(pickRuntime(runtimesJson(runtime('26.4'), runtime('26.5')), '26.5')).toEqual({
      runtime: runtime('26.5'),
    });
    expect(pickRuntime(runtimesJson(runtime('26.5.1')), '26.5').runtime.version).toBe('26.5.1');
    expect(pickRuntime(runtimesJson(runtime('18.6'), runtime('18.5')), '18').runtime.version).toBe(
      '18.6',
    );
  });

  it('falls back to the newest available iOS runtime and says so', () => {
    const picked = pickRuntime(
      runtimesJson(runtime('26.4'), runtime('26.6'), runtime('26.10', undefined, false)),
      '26.5',
    );
    expect(picked.runtime.version).toBe('26.6');
    expect(picked.note).toBe('iOS 26.5 is not installed: the lane used iOS 26.6');
  });

  it('ignores other platforms and refuses when no iOS runtime is available', () => {
    const watch = { ...runtime('26.5'), platform: 'watchOS' };
    expect(() => pickRuntime(runtimesJson(watch), '26.5')).toThrow(
      'ios-sim-run: no iOS simulator runtime is available',
    );
    expect(() => pickRuntime('{}', '26.5')).toThrow('no iOS simulator runtime');
  });
});

describe('planDevices (05 §17: iPhone 17 and the small device)', () => {
  it('plans iPhone 17, and iPhone SE (3rd generation) as the small device when the runtime has it', () => {
    expect(planDevices(['iPhone 17', 'small'], runtime('26.5'))).toEqual([
      { label: 'iPhone 17', name: 'iPhone 17', typeId: 'type.17' },
      { label: 'small', name: 'iPhone SE (3rd generation)', typeId: 'type.se3' },
    ]);
  });

  it('falls back to iPhone 16e at the largest text size', () => {
    expect(planDevices(['small'], runtime('26.5', [P17, E16]))).toEqual([
      {
        label: 'small',
        name: 'iPhone 16e',
        typeId: 'type.16e',
        contentSize: LARGEST_TEXT,
        note: 'iPhone SE (3rd generation) is not offered on iOS 26.5: iPhone 16e at the largest text size',
      },
    ]);
    expect(LARGEST_TEXT).toBe('accessibility-extra-extra-extra-large');
  });

  it('refuses a device the runtime does not offer', () => {
    expect(() => planDevices(['small'], runtime('26.5', [P17]))).toThrow(
      'ios-sim-run: iOS 26.5 offers neither iPhone SE (3rd generation) nor iPhone 16e',
    );
    expect(() => planDevices(['iPhone 99'], runtime('26.5'))).toThrow(
      'ios-sim-run: iOS 26.5 does not offer iPhone 99',
    );
    expect(() =>
      planDevices(['iPhone 17'], { ...runtime('26.5'), supportedDeviceTypes: undefined }),
    ).toThrow('ios-sim-run: simctl did not list the device types of iOS 26.5');
  });
});

describe('file names carry the commit SHA', () => {
  it('slugs a device name', () => {
    expect(slug('iPhone SE (3rd generation)')).toBe('iphone-se-3rd-generation');
    expect(slug('iPhone 17')).toBe('iphone-17');
  });

  it('names the video, the screenshot and the JUnit report of a device', () => {
    expect(artefacts('out/ios', 'out/junit.xml', 'abc1234', 'iPhone 17')).toEqual({
      video: 'out/ios/abc1234-iphone-17.mp4',
      screenshot: 'out/ios/abc1234-iphone-17.png',
      junit: 'out/junit-abc1234-iphone-17.xml',
    });
  });

  it('shortens a commit SHA to the seven characters the About screen shows', () => {
    expect(shortSha('20C3B8A0123456789abcdef0123456789abcdef0')).toBe('20c3b8a');
    expect(shortSha('20c3b8a')).toBe('20c3b8a');
    expect(() => shortSha('main')).toThrow('ios-sim-run: no commit SHA');
    expect(() => shortSha(undefined)).toThrow('ios-sim-run: no commit SHA');
  });
});

describe('maestroArgs', () => {
  it('runs the suite on one simulator, with JUnit output and the SHA the flow looks for', () => {
    const args = maestroArgs(
      'UDID-1',
      'ios-evidence',
      'out/junit-abc1234-iphone-17.xml',
      'abc1234',
    );
    expect(args.slice(0, 3)).toEqual(['--device', 'UDID-1', 'test']);
    expect(args[3]?.replace(/\\/g, '/')).toMatch(/\/e2e\/maestro$/);
    expect(args.slice(4)).toEqual([
      '--include-tags',
      'ios-evidence',
      '--format',
      'junit',
      '--output',
      'out/junit-abc1234-iphone-17.xml',
      '-e',
      'COMMIT=abc1234',
    ]);
  });
});

describe('the pinned Maestro (ADR 0007)', () => {
  it('is the release B04d checked, with the digest ADR 0007 and docs/devices.md record', () => {
    expect(MAESTRO.version).toBe('2.11.0');
    expect(MAESTRO.url).toBe(
      'https://github.com/mobile-dev-inc/Maestro/releases/download/cli-2.11.0/maestro.zip',
    );
    expect(repoFile('docs/adr/0007-maestro-and-the-api-36-result.md')).toContain(MAESTRO.sha256);
    expect(repoFile('docs/devices.md')).toContain(MAESTRO.sha256);
  });

  it('refuses a download whose SHA-256 differs', () => {
    const data = new TextEncoder().encode('maestro');
    const digest = createHash('sha256').update(data).digest('hex');
    expect(() => {
      verifySha256(data, digest);
    }).not.toThrow();
    expect(() => {
      verifySha256(data, '0'.repeat(64));
    }).toThrow(`ios-sim-run: maestro.zip has SHA-256 ${digest}, expected ${'0'.repeat(64)}`);
  });
});

describe('installMaestro and maestroEnv (ADR 0007; B06 review R2-2)', () => {
  const zip = new TextEncoder().encode('maestro.zip bytes');
  const pin = { ...MAESTRO, sha256: createHash('sha256').update(zip).digest('hex') };
  const dir = join('cache', 'maestro-2.11.0');
  const bin = join(dir, 'maestro', 'bin', 'maestro');

  function fakeIo(
    options: { status?: number; data?: Uint8Array; cached?: boolean; unzip?: number } = {},
  ) {
    const calls: string[] = [];
    const io: MaestroIo = {
      exists: (path) => options.cached === true && path === bin,
      download: (url) => {
        calls.push(`download ${url}`);
        return Promise.resolve({ status: options.status ?? 200, data: options.data ?? zip });
      },
      mkdir: (path) => calls.push(`mkdir ${path}`),
      writeFile: (path) => calls.push(`write ${path}`),
      unzip: (file, into) => {
        calls.push(`unzip ${file} ${into}`);
        return options.unzip ?? 0;
      },
    };
    return { io, calls };
  }

  it('downloads the pinned release, checks its SHA-256, then writes and unzips it', async () => {
    const { io, calls } = fakeIo();
    expect(await installMaestro(dir, io, pin)).toBe(bin);
    expect(calls).toEqual([
      `download ${MAESTRO.url}`,
      `mkdir ${dir}`,
      `write ${join(dir, 'maestro.zip')}`,
      `unzip ${join(dir, 'maestro.zip')} ${dir}`,
    ]);
  });

  it('refuses a download whose SHA-256 differs and writes nothing (the pin of main)', async () => {
    const { io, calls } = fakeIo();
    await expect(installMaestro(dir, io)).rejects.toThrow(
      `ios-sim-run: maestro.zip has SHA-256 ${pin.sha256}, expected ${MAESTRO.sha256}`,
    );
    expect(calls).toEqual([`download ${MAESTRO.url}`]);
  });

  it('refuses a failed download and a failed unzip', async () => {
    await expect(installMaestro(dir, fakeIo({ status: 404 }).io, pin)).rejects.toThrow(
      'ios-sim-run: maestro.zip download answered 404',
    );
    await expect(installMaestro(dir, fakeIo({ unzip: 1 }).io, pin)).rejects.toThrow(
      'ios-sim-run: ditto could not unzip maestro.zip',
    );
  });

  it('uses the cached binary without downloading again', async () => {
    const { io, calls } = fakeIo({ cached: true });
    expect(await installMaestro(dir, io, pin)).toBe(bin);
    expect(calls).toEqual([]);
  });

  it('turns Maestro usage reports off whatever the environment says, and keeps the rest', () => {
    expect(maestroEnv({ PATH: '/usr/bin', MAESTRO_CLI_NO_ANALYTICS: '0' })).toEqual({
      PATH: '/usr/bin',
      MAESTRO_CLI_NO_ANALYTICS: '1',
    });
  });
});

interface Call {
  command: string;
  args: string[];
}

function fakeDeps(
  options: {
    runtimes?: string;
    exists?: boolean;
    maestroStatus?: number;
    contentSize?: string;
    createStatus?: number;
  } = {},
): { deps: Deps; calls: Call[]; files: Map<string, string>; logs: string[]; stopped: string[] } {
  const calls: Call[] = [];
  const files = new Map<string, string>();
  const logs: string[] = [];
  const stopped: string[] = [];
  let created = 0;
  const deps: Deps = {
    run(command, args) {
      calls.push({ command, args });
      const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
      if (command === 'xcrun' && args[1] === 'list') {
        return ok(options.runtimes ?? runtimesJson(runtime('26.5')));
      }
      if (command === 'xcrun' && args[1] === 'create') {
        created += 1;
        if (options.createStatus !== undefined) {
          return { status: options.createStatus, stdout: '', stderr: 'Invalid device type' };
        }
        return ok(`0000000${String(created)}-AAAA-BBBB-CCCC-DDDDEEEEFFFF\n`);
      }
      if (command === 'xcrun' && args[1] === 'ui' && args.length === 4) {
        return ok(`${options.contentSize ?? 'large'}\n`);
      }
      if (command === 'maestro') {
        return { status: options.maestroStatus ?? 0, stdout: '', stderr: '' };
      }
      return ok();
    },
    record(udid, file) {
      calls.push({ command: 'record', args: [udid, file] });
      return {
        stop: () => {
          stopped.push(file);
          return Promise.resolve();
        },
      };
    },
    exists: () => options.exists ?? true,
    list: () => ['CoUSJE2E.app'],
    writeFile(path, text) {
      files.set(path, text);
    },
    log(line) {
      logs.push(line);
    },
  };
  return { deps, calls, files, logs, stopped };
}

const RUN = {
  mode: 'run' as const,
  app: 'build',
  suite: 'ios-evidence',
  devices: ['iPhone 17', 'small'],
  record: true,
  junit: 'out/junit.xml',
  runtime: '26.5',
  out: 'out/ios',
};

const simctl = (calls: Call[]): string[] =>
  calls
    .filter((call) => call.command === 'xcrun')
    .map((call) =>
      call.args
        .slice(1, 3)
        .join(' ')
        .replace(/ .*-AAAA-.*$/, ' <udid>'),
    );

describe('runLane (boot, install, test, record)', () => {
  it('boots each device, installs the .app, records, runs the suite, takes the screenshot and cleans up', async () => {
    const { deps, calls, files, stopped } = fakeDeps();
    expect(await runLane(RUN, 'abc1234', deps)).toBe(0);
    expect(simctl(calls)).toEqual([
      'list runtimes',
      'create CoUSJ iPhone 17',
      'bootstatus <udid>',
      'ui <udid>',
      'install <udid>',
      'io <udid>',
      'shutdown <udid>',
      'delete <udid>',
      'create CoUSJ small',
      'bootstatus <udid>',
      'ui <udid>',
      'install <udid>',
      'io <udid>',
      'shutdown <udid>',
      'delete <udid>',
    ]);
    const install = calls.find((call) => call.args[1] === 'install');
    expect(install?.args.at(-1)).toBe('build/CoUSJE2E.app');
    const order = calls.map((call) => call.command);
    expect(order.indexOf('record')).toBeLessThan(order.indexOf('maestro'));
    expect(stopped).toEqual(['out/ios/abc1234-iphone-17.mp4', 'out/ios/abc1234-small.mp4']);
    const io = calls.filter((call) => call.args[1] === 'io');
    expect(io[0]?.args.slice(3)).toEqual(['screenshot', 'out/ios/abc1234-iphone-17.png']);
    const summary = JSON.parse(files.get('out/ios/abc1234-summary.json') ?? '{}') as {
      commit: string;
      runtime: string;
      devices: { label: string; name: string; contentSize: string; maestro: string }[];
    };
    expect(summary.commit).toBe('abc1234');
    expect(summary.runtime).toBe('26.5');
    expect(
      summary.devices.map((device) => [device.name, device.contentSize, device.maestro]),
    ).toEqual([
      ['iPhone 17', 'large', 'passed'],
      ['iPhone SE (3rd generation)', 'large', 'passed'],
    ]);
  });

  it('names the small device by its label in the file names', async () => {
    const { deps, calls } = fakeDeps();
    await runLane(RUN, 'abc1234', deps);
    const maestro = calls.filter((call) => call.command === 'maestro');
    expect(maestro.map((call) => call.args[call.args.indexOf('--output') + 1])).toEqual([
      'out/junit-abc1234-iphone-17.xml',
      'out/junit-abc1234-small.xml',
    ]);
  });

  it('sets the largest text size on iPhone 16e and checks it took (the simctl ui content_size check)', async () => {
    const run = { ...RUN, devices: ['small'] };
    const types = runtimesJson(runtime('26.5', [P17, E16]));
    const good = fakeDeps({ runtimes: types, contentSize: LARGEST_TEXT });
    expect(await runLane(run, 'abc1234', good.deps)).toBe(0);
    const ui = good.calls.filter((call) => call.args[1] === 'ui').map((call) => call.args.slice(3));
    expect(ui).toEqual([['content_size', LARGEST_TEXT], ['content_size']]);

    const bad = fakeDeps({ runtimes: types, contentSize: 'large' });
    expect(await runLane(run, 'abc1234', bad.deps)).toBe(1);
    expect(bad.logs).toContain(
      `ios-sim-run: small: the text size is large, not ${LARGEST_TEXT} (the content_size check)`,
    );
    expect(bad.calls.some((call) => call.command === 'maestro')).toBe(false);
    expect(simctl(bad.calls).slice(-2)).toEqual(['shutdown <udid>', 'delete <udid>']);
  });

  it('stops before booting anything when the .app has no privacy manifest', async () => {
    const { deps, calls, logs } = fakeDeps({ exists: false });
    expect(await runLane(RUN, 'abc1234', deps)).toBe(1);
    expect(calls).toEqual([]);
    expect(logs).toEqual([
      'ios-sim-run: build/CoUSJE2E.app has no PrivacyInfo.xcprivacy (05 §18.2, ADR 0006)',
    ]);
  });

  it('fails when the suite fails, still keeps the screenshot and the video, and goes on to the next device', async () => {
    const { deps, calls, files, stopped } = fakeDeps({ maestroStatus: 1 });
    expect(await runLane(RUN, 'abc1234', deps)).toBe(1);
    expect(calls.filter((call) => call.command === 'maestro')).toHaveLength(2);
    expect(calls.filter((call) => call.args[3] === 'screenshot')).toHaveLength(2);
    expect(stopped).toHaveLength(2);
    expect(files.get('out/ios/abc1234-summary.json')).toContain('"maestro": "failed"');
  });

  it('records the runtime fallback in the summary and the log', async () => {
    const { deps, files, logs } = fakeDeps({ runtimes: runtimesJson(runtime('26.6')) });
    expect(await runLane({ ...RUN, record: false }, 'abc1234', deps)).toBe(0);
    expect(logs).toContain('ios-sim-run: iOS 26.5 is not installed: the lane used iOS 26.6');
    const summary = JSON.parse(files.get('out/ios/abc1234-summary.json') ?? '{}') as {
      runtime: string;
      notes: string[];
    };
    expect(summary.runtime).toBe('26.6');
    expect(summary.notes).toEqual(['iOS 26.5 is not installed: the lane used iOS 26.6']);
  });

  it('runs without recording when --record is not given', async () => {
    const { deps, calls } = fakeDeps();
    await runLane({ ...RUN, record: false }, 'abc1234', deps);
    expect(calls.some((call) => call.command === 'record')).toBe(false);
  });

  it('fails the lane when one device fails and the other passes (B06 review R2-1)', async () => {
    const { deps, files } = fakeDeps();
    const run = deps.run.bind(deps);
    let suites = 0;
    deps.run = (command, args) => {
      if (command !== 'maestro') return run(command, args);
      suites += 1;
      return { status: suites === 2 ? 1 : 0, stdout: '', stderr: '' };
    };
    expect(await runLane(RUN, 'abc1234', deps)).toBe(1);
    const summary = JSON.parse(files.get('out/ios/abc1234-summary.json') ?? '{}') as {
      devices: { label: string; maestro: string }[];
    };
    expect(summary.devices.map((device) => [device.label, device.maestro])).toEqual([
      ['iPhone 17', 'passed'],
      ['small', 'failed'],
    ]);
  });

  it('fails a device whose simulator cannot be created, naming simctl', async () => {
    const { deps, logs } = fakeDeps({ createStatus: 1 });
    expect(await runLane({ ...RUN, devices: ['iPhone 17'] }, 'abc1234', deps)).toBe(1);
    expect(logs).toContain(
      'ios-sim-run: iPhone 17: xcrun simctl create failed (exit 1): Invalid device type',
    );
  });
});

describe('the ios-evidence suite exists', () => {
  it('has at least one flow tagged ios-evidence, which checks the About screen shows the commit', () => {
    const flows = readdirSync(fileURLToPath(new URL('../../e2e/maestro/', import.meta.url)))
      .filter((file) => file.endsWith('.yaml'))
      .map((file) => repoFile(`e2e/maestro/${file}`));
    const tagged = flows.filter((text) => {
      const header = parse(text.split(/^---$/m)[0] ?? '') as { tags?: string[] } | null;
      return header?.tags?.includes('ios-evidence') === true;
    });
    expect(tagged.length).toBeGreaterThan(0);
    expect(tagged.some((text) => text.includes('${COMMIT}'))).toBe(true);
  });
});

// The first real run (issue #74) lost the reason the app stopped: nothing kept the crash report or the log.
describe('what a failed simulator keeps to say why (issue #74)', () => {
  const REPORTS = '/Users/builder/Library/Logs/DiagnosticReports';
  const run = { ...RUN, devices: ['iPhone 17'] };
  // The reports appear when a flow has run, as they do on the Mac: none are there before.
  const withReports = (maestroStatus: number, names: string[]) => {
    const fake = fakeDeps({ maestroStatus });
    const copies: string[] = [];
    let ran = 0;
    const inner = fake.deps.run.bind(fake.deps);
    fake.deps.run = (command, args) => {
      if (command === 'maestro') ran += 1;
      const result = inner(command, args);
      return args.includes('spawn') ? { status: 0, stdout: 'the app log\n', stderr: '' } : result;
    };
    fake.deps.crashReports = REPORTS;
    fake.deps.list = (dir) => (dir === REPORTS ? (ran > 0 ? names : []) : ['CoUSJE2E.app']);
    fake.deps.copy = (from, to) => copies.push(`${from} > ${to}`);
    return { ...fake, copies, ran: () => ran };
  };

  it('copies the crash reports of the app, and no other process, into the artefacts', async () => {
    const { deps, copies } = withReports(1, [
      'CoUSJE2E-2026-12-27-105500.ips',
      'maestro-driver-2026-12-27-105501.ips',
      'CoUSJE2E_2026-12-27-105502_host.crash',
      'CoUSJE2E-notes.txt',
    ]);
    expect(await runLane(run, 'abc1234', deps)).toBe(1);
    expect(copies).toEqual([
      `${REPORTS}/CoUSJE2E-2026-12-27-105500.ips > out/ios/CoUSJE2E-2026-12-27-105500.ips`,
      `${REPORTS}/CoUSJE2E_2026-12-27-105502_host.crash > out/ios/CoUSJE2E_2026-12-27-105502_host.crash`,
    ]);
  });

  it('keeps the simulator log of the app, read before the simulator is shut down', async () => {
    const { deps, calls, files } = withReports(1, []);
    await runLane(run, 'abc1234', deps);
    expect(files.get('out/ios/abc1234-iphone-17.log')).toBe('the app log\n');
    const at = calls.findIndex((call) => call.args.includes('spawn'));
    expect(calls[at]?.args.slice(3)).toEqual([
      'log',
      'show',
      '--style',
      'compact',
      '--info',
      '--last',
      '10m',
      '--predicate',
      // Other processes (SpringBoard, launchd) are where a kill from outside would be explained.
      'process == "CoUSJE2E" OR eventMessage CONTAINS "CoUSJE2E" OR eventMessage CONTAINS "app.cousj.dev"',
    ]);
    expect(at).toBeLessThan(calls.findIndex((call) => call.args[1] === 'shutdown'));
  });

  it('keeps no log of a signed-in run, which may hold what a member saw', async () => {
    const { deps, calls, copies } = withReports(1, ['CoUSJE2E-2026-12-27-105500.ips']);
    await runLane({ ...run, variant: 'staging' }, 'abc1234', deps);
    expect(calls.some((call) => call.args.includes('spawn'))).toBe(false);
    expect(copies).toHaveLength(1);
  });

  it('reads nothing after a suite that passed', async () => {
    const { deps, calls, copies } = withReports(0, ['CoUSJE2E-2026-12-27-105500.ips']);
    expect(await runLane(run, 'abc1234', deps)).toBe(0);
    expect(calls.some((call) => call.args.includes('spawn'))).toBe(false);
    expect(copies).toEqual([]);
  });

  it('says so, and still reports the suite as failed, when the evidence cannot be read', async () => {
    const { deps, logs, files } = withReports(1, ['CoUSJE2E-2026-12-27-105500.ips']);
    deps.copy = () => {
      throw new Error('disk full');
    };
    expect(await runLane(run, 'abc1234', deps)).toBe(1);
    expect(logs).toContain('ios-sim-run: CoUSJE2E-2026-12-27-105500.ips was not kept: disk full');
    expect(files.get('out/ios/abc1234-summary.json')).toContain('"maestro": "failed"');
  });

  // macOS writes the report some seconds after the app stops (M1 of the review).
  it('waits for a report that is written late', async () => {
    const { deps, copies, ran } = withReports(1, []);
    let looks = 0;
    deps.list = (dir) => {
      if (dir !== REPORTS) return ['CoUSJE2E.app'];
      if (ran() > 0) looks += 1;
      return looks > 3 ? ['CoUSJE2E-late.ips'] : [];
    };
    await runLane(run, 'abc1234', deps);
    expect(copies).toContain(`${REPORTS}/CoUSJE2E-late.ips > out/ios/CoUSJE2E-late.ips`);
  });

  // Every simulator writes into the one folder of the Mac (round 2 of the review).
  it("waits for the second simulator's own report, not satisfied by the first's", async () => {
    const { deps, copies, ran } = withReports(1, []);
    let looks = 0;
    deps.list = (dir) => {
      if (dir !== REPORTS) return ['CoUSJE2E.app'];
      if (ran() < 2) return ran() === 1 ? ['CoUSJE2E-first.ips'] : [];
      looks += 1;
      return ['CoUSJE2E-first.ips', ...(looks > 4 ? ['CoUSJE2E-second.ips'] : [])];
    };
    await runLane(RUN, 'abc1234', deps);
    expect(copies).toEqual([
      `${REPORTS}/CoUSJE2E-first.ips > out/ios/CoUSJE2E-first.ips`,
      `${REPORTS}/CoUSJE2E-second.ips > out/ios/CoUSJE2E-second.ips`,
    ]);
  });

  it('says that there is no report, and which others there are, so a miss is not silent', async () => {
    const { deps, logs } = withReports(1, ['SpringBoard-1.ips']);
    await runLane(run, 'abc1234', deps);
    expect(logs).toContain(
      'ios-sim-run: no new crash report for CoUSJE2E; reports there: SpringBoard-1.ips',
    );
  });

  it('keeps what log show printed even when it did not end cleanly', async () => {
    const { deps, files } = withReports(1, []);
    const inner = deps.run.bind(deps);
    deps.run = (command, args) =>
      args.includes('spawn')
        ? { status: null, stdout: 'half a log\n', stderr: 'too long' }
        : inner(command, args);
    await runLane(run, 'abc1234', deps);
    expect(files.get('out/ios/abc1234-iphone-17.log')).toBe('half a log\ntoo long');
  });

  it("keeps Maestro's own log of the About run, which says what kind of stop it saw", async () => {
    const { deps, calls } = withReports(1, []);
    await runLane(run, 'abc1234', deps);
    const maestro = calls.find((call) => call.command === 'maestro')?.args ?? [];
    expect(maestro[maestro.indexOf('--debug-output') + 1]).toBe('out/ios/debug/iphone-17-suite');
    const lanes = (
      parse(readFileSync(new URL('../../codemagic.yaml', import.meta.url), 'utf8')) as {
        workflows: Record<string, { artifacts: string[] }>;
      }
    ).workflows;
    expect(lanes['ios-sim-lane']?.artifacts).toContain('out/ios/debug/**/maestro.log');
  });

  it('both Codemagic workflows upload the crash reports, and only the About one the log', () => {
    const lanes = (
      parse(readFileSync(new URL('../../codemagic.yaml', import.meta.url), 'utf8')) as {
        workflows: Record<string, { artifacts: string[] }>;
      }
    ).workflows;
    const about = lanes['ios-sim-lane']?.artifacts ?? [];
    const signedIn = lanes['ios-sim-signed-in']?.artifacts ?? [];
    for (const kept of [about, signedIn]) {
      expect(kept).toContain('out/ios/*.ips');
      expect(kept).toContain('out/ios/*.crash');
    }
    expect(about).toContain('out/ios/*.log');
    expect(signedIn.filter((path) => path.endsWith('.log'))).toEqual([]);
  });
});

// Maestro prints no reason when the error is not one of its assertions, and a signed-in run keeps no log (the
// log may hold the typed password). The step log gets the kind of error and the step, never their text.
describe('what a failed signed-in flow says about why (issue #74)', () => {
  const SIGNED = { ...RUN, variant: 'staging' as const };
  const LOG = [
    'INFO  Launch app "app.cousj.staging"',
    'ERROR Failed to complete flow',
    'java.lang.IllegalArgumentException: wrong argument value hunter2-not-real was provided',
    '\tat util.LocalSimulatorUtils.setLocationPermission(LocalSimulatorUtils.kt:573)',
    'Caused by: util.SimctlError: boom',
    'java.lang.IllegalArgumentException: again',
  ].join('\n');
  const failing = (maestroStatus: number) => {
    const fake = fakeDeps({ maestroStatus });
    fake.deps.tree = () => [
      'maestro.log',
      'sign-in/screenshots/step-003-launchApp-app.cousj.staging.png',
      'sign-in/screenshots/step-012-inputText-hunter2-not-real.png',
      'sign-in/commands.json',
    ];
    fake.deps.read = () => LOG;
    return fake;
  };

  it('names the error classes and the failed steps by number and type only', async () => {
    const { deps, logs } = failing(1);
    await runLane(SIGNED, 'abc1234', deps);
    expect(logs).toContain(
      'ios-sim-run: iPhone 17: errors java.lang.IllegalArgumentException, util.SimctlError; ' +
        'steps sign-in/step-003-launchApp, sign-in/step-012-inputText',
    );
    expect(logs.join('\n')).not.toContain('hunter2');
  });

  it('says nothing of the kind after a pass', async () => {
    const { deps, logs } = failing(0);
    await runLane(SIGNED, 'abc1234', deps);
    expect(logs.join('\n')).not.toContain('steps sign-in');
  });

  it('keeps the suite failed, and says so, when the log cannot be read', async () => {
    const { deps, logs } = failing(1);
    deps.read = () => {
      throw new Error('gone');
    };
    expect(await runLane(SIGNED, 'abc1234', deps)).toBe(1);
    expect(logs).toContain('ios-sim-run: iPhone 17: the failure could not be read: gone');
  });
});
