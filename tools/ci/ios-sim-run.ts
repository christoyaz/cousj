// The iOS simulator lane's runner (design 09 §5.5; B06; ADR 0003). It runs on the Codemagic Mac after the
// simulator build: it checks the built .app carries its privacy manifest (S0-144), boots iPhone 17 and the
// small device of 05 §17 (iPhone SE (3rd generation), else iPhone 16e at the largest text size, with the
// `simctl ui content_size` check), installs the .app, records the screen, runs the Maestro suite (Maestro
// pinned and checksum-verified, ADR 0007), takes a screenshot and names every file with the commit SHA,
// which the About screen shows on camera. `--check-xcode` asserts the selected Xcode before the build.
// It needs macOS and Xcode; the logic is tested with a fake simctl (ios-sim-run.test.ts).
// Usage: node tools/ci/ios-sim-run.ts --check-xcode 26.6
//        node tools/ci/ios-sim-run.ts --app <.app or its folder> --suite <tag> [--devices "iPhone 17,small"]
//          [--record] [--junit out/junit.xml] [--runtime 26.5] [--variant staging]
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';

/** The Maestro CLI of ADR 0007, with the digest B04d checked against the release's published one. */
export const MAESTRO = {
  version: '2.11.0',
  url: 'https://github.com/mobile-dev-inc/Maestro/releases/download/cli-2.11.0/maestro.zip',
  sha256: '5384593cb4e7a106489e75a821d157dd43f4e438df6bc308b72e82c685e1283a',
};

const SMALL = 'iPhone SE (3rd generation)';
const SMALL_FALLBACK = 'iPhone 16e';
/** The largest text size of the simulator (`xcrun simctl ui <device> content_size`). */
export const LARGEST_TEXT = 'accessibility-extra-extra-extra-large';

export type Options =
  | { mode: 'check-xcode'; xcode: string }
  | {
      mode: 'run';
      app: string;
      suite: string;
      devices: string[];
      record: boolean;
      junit: string;
      runtime: string;
      out: string;
      /** `staging`: the flows are run against the staging app. */
      variant?: 'staging';
    };

type RunOptions = Extract<Options, { mode: 'run' }>;

const fail = (message: string): never => {
  throw new Error(`ios-sim-run: ${message}`);
};

export function parseArgs(argv: string[]): Options {
  const values = new Map<string, string | undefined>();
  let record = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? '';
    if (arg === '--record') {
      record = true;
    } else if (
      [
        '--check-xcode',
        '--app',
        '--suite',
        '--devices',
        '--junit',
        '--runtime',
        '--variant',
      ].includes(arg)
    ) {
      values.set(arg, argv[index + 1]);
      index += 1;
    } else {
      fail(`unknown argument ${arg}`);
    }
  }
  if (values.has('--check-xcode')) {
    const xcode = values.get('--check-xcode') ?? '';
    if (!/^\d+\.\d+(?:\.\d+)?$/.test(xcode)) fail('the Xcode version must be x.y or x.y.z');
    return { mode: 'check-xcode', xcode };
  }
  const app = values.get('--app') ?? '';
  if (app === '') fail('name the app with --app');
  const suite = values.get('--suite') ?? '';
  if (!/^[a-z0-9-]+$/.test(suite)) fail('name the suite (a Maestro tag) with --suite');
  const devices = (values.get('--devices') ?? 'iPhone 17,small')
    .split(',')
    .map((device) => device.trim())
    .filter((device) => device !== '');
  if (devices.length === 0) fail('name at least one device with --devices');
  const runtime = values.get('--runtime') ?? '26.5';
  if (!/^\d+(?:\.\d+)?$/.test(runtime)) fail('the runtime must be x or x.y');
  const junit = values.get('--junit') ?? 'out/junit.xml';
  if (!junit.endsWith('.xml')) fail('--junit must end in .xml');
  const variant = values.has('--variant') ? (values.get('--variant') ?? '') : undefined;
  if (variant !== undefined && variant !== 'staging') fail('--variant takes staging only');
  return {
    mode: 'run',
    app,
    suite,
    devices,
    record,
    junit,
    runtime,
    out: 'out/ios',
    ...(variant === 'staging' ? { variant } : {}),
  };
}

/** null when `xcodebuild -version` names the asked Xcode (or one of its patch releases). */
export function checkXcode(output: string, wanted: string): string | null {
  const selected = /^Xcode (\S+)\s*$/m.exec(output.split(/\r?\n/)[0] ?? '')?.[1];
  if (selected === undefined)
    return 'ios-sim-run: xcodebuild -version did not name an Xcode version';
  return selected === wanted || selected.startsWith(`${wanted}.`)
    ? null
    : `ios-sim-run: Xcode ${selected} is selected, ADR 0003 asks for Xcode ${wanted}`;
}

/** The .app itself, or the one .app of a build products folder. */
export function findApp(path: string, list: (dir: string) => string[]): string {
  if (path.endsWith('.app')) return path;
  const apps = list(path).filter((entry) => entry.endsWith('.app'));
  if (apps.length === 0) fail(`no .app in ${path}`);
  if (apps.length > 1) fail(`${String(apps.length)} .app bundles in ${path}`);
  return `${path}/${apps[0] ?? ''}`;
}

/** S0-144: the built .app must carry PrivacyInfo.xcprivacy, or the run fails (05 §18.2, ADR 0006). */
export function checkPrivacyManifest(
  app: string,
  exists: (path: string) => boolean,
): string | null {
  return exists(`${app}/PrivacyInfo.xcprivacy`)
    ? null
    : `ios-sim-run: ${app} has no PrivacyInfo.xcprivacy (05 §18.2, ADR 0006)`;
}

export interface DeviceType {
  name: string;
  identifier: string;
}

export interface Runtime {
  identifier: string;
  version: string;
  platform?: string;
  isAvailable?: boolean;
  supportedDeviceTypes?: DeviceType[] | undefined;
}

const versionParts = (version: string): number[] => version.split('.').map(Number);
const newer = (a: Runtime, b: Runtime): number => {
  const [x, y] = [versionParts(a.version), versionParts(b.version)];
  for (let index = 0; index < Math.max(x.length, y.length); index += 1) {
    const diff = (y[index] ?? 0) - (x[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
};

/** The asked iOS runtime from `xcrun simctl list runtimes --json`, else the newest one, with a note. */
export function pickRuntime(json: string, wanted: string): { runtime: Runtime; note?: string } {
  const listed = (JSON.parse(json) as { runtimes?: Runtime[] }).runtimes ?? [];
  const available = listed
    .filter((runtime) => runtime.platform === 'iOS' && runtime.isAvailable !== false)
    .sort(newer);
  const match = available.find(
    (runtime) => runtime.version === wanted || runtime.version.startsWith(`${wanted}.`),
  );
  if (match !== undefined) return { runtime: match };
  const newest = available[0] ?? fail('no iOS simulator runtime is available');
  return {
    runtime: newest,
    note: `iOS ${wanted} is not installed: the lane used iOS ${newest.version}`,
  };
}

export interface DevicePlan {
  label: string;
  name: string;
  typeId: string;
  contentSize?: string;
  note?: string;
}

/** The simulators to create: a named device type, or `small` (05 §17). */
export function planDevices(requested: string[], runtime: Runtime): DevicePlan[] {
  const ios = `iOS ${runtime.version}`;
  const types =
    runtime.supportedDeviceTypes ?? fail(`simctl did not list the device types of ${ios}`);
  const find = (name: string): DeviceType | undefined => types.find((type) => type.name === name);
  return requested.map((label): DevicePlan => {
    if (label !== 'small') {
      const type = find(label) ?? fail(`${ios} does not offer ${label}`);
      return { label, name: type.name, typeId: type.identifier };
    }
    const se = find(SMALL);
    if (se !== undefined) return { label, name: se.name, typeId: se.identifier };
    const fallback =
      find(SMALL_FALLBACK) ?? fail(`${ios} offers neither ${SMALL} nor ${SMALL_FALLBACK}`);
    return {
      label,
      name: fallback.name,
      typeId: fallback.identifier,
      contentSize: LARGEST_TEXT,
      note: `${SMALL} is not offered on ${ios}: ${SMALL_FALLBACK} at the largest text size`,
    };
  });
}

export const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Every file of a device carries the commit SHA. */
export function artefacts(
  out: string,
  junit: string,
  sha: string,
  label: string,
): { video: string; screenshot: string; junit: string } {
  const name = `${sha}-${slug(label)}`;
  return {
    video: `${out}/${name}.mp4`,
    screenshot: `${out}/${name}.png`,
    junit: junit.replace(/\.xml$/, `-${name}.xml`),
  };
}

/** The seven characters the About screen shows (app.config.ts `commit()`). */
export function shortSha(value: string | undefined): string {
  if (value === undefined || !/^[0-9a-f]{7,40}$/i.test(value.trim())) {
    fail('no commit SHA (CM_COMMIT, else git rev-parse HEAD)');
  }
  return (value ?? '').trim().toLowerCase().slice(0, 7);
}

/** A flow as the staging app takes it (01 §7.3): its identifier and its scheme. The files stay as they are. */
export const forStaging = (flow: string): string =>
  flow
    .replaceAll('app.cousj.dev', 'app.cousj.staging')
    .replaceAll('cousj-dev://', 'cousj-staging://');

/** e2e/maestro, or, for the staging app, a copy of it under `out` written for that app. */
function flowsDir(variant: 'staging' | undefined, out: string): string {
  const source = join(repoRoot, 'e2e/maestro');
  if (variant === undefined) return source;
  const target = join(out, 'maestro-staging');
  cpSync(source, target, { recursive: true });
  for (const file of readdirSync(target, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.yaml')) continue;
    const path = join(target, file);
    writeFileSync(path, forStaging(readFileSync(path, 'utf8')));
  }
  return target;
}

/** One flow of a run, with what it is told (maestro's -e). */
export interface Step {
  flow: string;
  env?: Record<string, string>;
}
/** One simulator's share of a run: its device, a text size when not the device's own, and its flows in order. */
export interface Pass {
  /** Tells this simulator's files apart from another's of the same device. */
  name?: string;
  device: string;
  contentSize?: string;
  steps: Step[];
}

const passenger = { PERSONA_USERNAME: 'maya.khoury' };

/** A flow's values on a simulator: at the largest text size the flows are told the text is large. */
export const textEnv = (
  contentSize: string | undefined,
  env: Record<string, string> | undefined,
): Record<string, string> | undefined =>
  contentSize === LARGEST_TEXT ? { ...env, LARGE_TEXT: 'yes' } : env;

/**
 * The rest of the DS-12 set, one flow at a time so that each has its persona. Two runs, so that each build stays
 * under the lane's 60 minutes. The order matters in the first: the arrival needs the seed's trip of today, and the
 * search looks for the trip published just before it, from the campus at the time the wheels show.
 */
export const RUNS: Record<string, Pass[]> = {
  // A simulator for each persona: staging keeps the browser session, and Keycloak refuses a second persona in it.
  'ios-ds12-actions': [
    {
      name: 'driver',
      device: 'iPhone 17',
      steps: [{ flow: 'arrival/arrived-wrap-up.yaml' }, { flow: 'publish/ios-from-campus.yaml' }],
    },
    {
      name: 'passenger',
      device: 'iPhone 17',
      steps: [
        { flow: 'arrival/arrived-wrap-up.yaml', env: { ...passenger, ARR_SIDE: 'passenger' } },
        { flow: 'find/ios-from-campus.yaml', env: passenger },
        { flow: 'chat/quick-reply.yaml', env: passenger },
      ],
    },
  ],
  'ios-ds12-sizes': [
    {
      // About twice the default size: the design's 200 %.
      device: 'iPhone 17',
      contentSize: 'accessibility-large',
      steps: [{ flow: 'a11y/font-scale-2.yaml', env: { LARGE_TEXT: 'yes' } }],
    },
    { device: 'iPhone 17', steps: [{ flow: 'pins/no-permission-no-drag.yaml' }] },
    {
      device: 'small',
      steps: [
        { flow: 'auth/sign-in.yaml' },
        { flow: 'home/where-to-campus.yaml' },
        { flow: 'pins/no-permission-no-drag.yaml' },
      ],
    },
  ],
};

/** One flow on one simulator: no tag filter, its own report, its own values. */
export function stepArgs(
  udid: string,
  flows: string,
  step: Step,
  junit: string,
  sha: string,
): string[] {
  return [
    '--device',
    udid,
    'test',
    join(flows, step.flow),
    '--format',
    'junit',
    '--output',
    junit,
    '-e',
    `COMMIT=${sha}`,
    ...Object.entries(step.env ?? {}).flatMap(([name, value]) => ['-e', `${name}=${value}`]),
  ];
}

export function maestroArgs(
  udid: string,
  suite: string,
  junit: string,
  sha: string,
  flows: string = join(repoRoot, 'e2e/maestro'),
): string[] {
  return [
    '--device',
    udid,
    'test',
    flows,
    '--include-tags',
    suite,
    '--format',
    'junit',
    '--output',
    junit,
    '-e',
    `COMMIT=${sha}`,
  ];
}

export function verifySha256(data: Uint8Array, expected: string): void {
  const digest = createHash('sha256').update(data).digest('hex');
  if (digest !== expected) fail(`maestro.zip has SHA-256 ${digest}, expected ${expected}`);
}

/** What installMaestro needs from the machine (tested with fakes). */
export interface MaestroIo {
  exists(path: string): boolean;
  download(url: string): Promise<{ status: number; data: Uint8Array }>;
  mkdir(path: string): void;
  writeFile(path: string, data: Uint8Array): void;
  /** ditto's exit status. */
  unzip(zip: string, dir: string): number | null;
}

/** Maestro 2.11.0 (ADR 0007): downloaded once into `dir`, refused unless its SHA-256 matches, unzipped with ditto. */
export async function installMaestro(
  dir: string,
  io: MaestroIo,
  pin: { url: string; sha256: string } = MAESTRO,
): Promise<string> {
  const bin = join(dir, 'maestro', 'bin', 'maestro');
  if (io.exists(bin)) return bin;
  const response = await io.download(pin.url);
  if (response.status < 200 || response.status > 299) {
    fail(`maestro.zip download answered ${String(response.status)}`);
  }
  verifySha256(response.data, pin.sha256);
  io.mkdir(dir);
  const zip = join(dir, 'maestro.zip');
  io.writeFile(zip, response.data);
  if (io.unzip(zip, dir) !== 0) fail('ditto could not unzip maestro.zip');
  return bin;
}

/** No usage reports to Maestro's maker (ADR 0007), whatever the environment says. */
export const maestroEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => ({
  ...env,
  MAESTRO_CLI_NO_ANALYTICS: '1',
});

export interface Deps {
  run(command: string, args: string[]): { status: number | null; stdout: string; stderr: string };
  record(udid: string, file: string): { stop(): Promise<void> };
  exists: (path: string) => boolean;
  list: (dir: string) => string[];
  writeFile(path: string, text: string): void;
  log(line: string): void;
  /** The Maestro binary; `maestro` on the PATH when not given. */
  maestro?: string;
  /** The flows' folder; e2e/maestro when not given. */
  flows?: string;
  /** Where macOS writes the simulator apps' crash reports; none are kept when not given. */
  crashReports?: string;
  copy?(from: string, to: string): void;
  /** A file's text, and every file under a folder; what a failed signed-in flow met is read with them. */
  read?: (path: string) => string;
  tree?: (dir: string) => string[];
  sleep?(ms: number): Promise<void>;
}

/** macOS writes a crash report some seconds after the app has stopped: how long one is waited for. */
const REPORT_WAIT = { tries: 20, ms: 1000 };

/** Every simulator writes its crash reports into this one folder of the Mac. */
const reportNames = (deps: Deps): string[] =>
  deps.crashReports !== undefined && deps.exists(deps.crashReports)
    ? deps.list(deps.crashReports).filter((file) => /\.(ips|crash)$/.test(file))
    : [];

/**
 * Why a flow failed, when the app itself stopped (issue #74): the app's crash reports that were not there
 * before it ran, waited for, into the artefacts.
 */
async function keepReports(
  app: string,
  before: ReadonlySet<string>,
  out: string,
  deps: Deps,
): Promise<void> {
  const reports = deps.crashReports;
  if (reports === undefined) return;
  const name = basename(app, '.app');
  let fresh: string[] = [];
  for (let tries = 1; fresh.length === 0 && tries <= REPORT_WAIT.tries; tries += 1) {
    if (tries > 1) await deps.sleep?.(REPORT_WAIT.ms);
    fresh = reportNames(deps).filter(
      (file) => !before.has(file) && (file.startsWith(`${name}-`) || file.startsWith(`${name}_`)),
    );
  }
  if (fresh.length === 0) {
    deps.log(
      `ios-sim-run: no new crash report for ${name}; reports there: ${reportNames(deps).join(', ') || 'none'}`,
    );
  }
  for (const file of fresh) {
    // One that cannot be copied does not cost the others.
    try {
      deps.copy?.(join(reports, file), join(out, file));
    } catch (error) {
      deps.log(`ios-sim-run: ${file} was not kept: ${(error as Error).message}`);
    }
  }
}

/**
 * The simulator's lines about the app, on the signed-out About run only: a signed-in run keeps no log, as
 * it may hold what a member saw.
 */
function keepLog(udid: string, app: string, log: string, deps: Deps): void {
  const name = basename(app, '.app');
  const shown = deps.run('xcrun', [
    'simctl',
    'spawn',
    udid,
    'log',
    'show',
    '--style',
    'compact',
    '--info',
    '--last',
    '10m',
    '--predicate',
    `process == "${name}" OR eventMessage CONTAINS "${name}" OR eventMessage CONTAINS "app.cousj.dev"`,
  ]);
  deps.writeFile(log, shown.status === 0 ? shown.stdout : shown.stdout + shown.stderr);
}

/** An exception's class as Java writes it, with its package: never the words after it. */
const ERROR_CLASS = /\b(?:[a-z][a-zA-Z0-9_]*\.)+[A-Z][A-Za-z0-9]*(?:Exception|Error)\b/g;
/** A step's picture: its folder, number and command type. What follows the type may be typed text. */
const STEP_PICTURE = /^(.*?)(?:screenshots\/)?(step-\d+-[A-Za-z]+)[^/]*\.png$/;

/**
 * What a failed signed-in flow met (issue #74), for the step log: Maestro prints no reason for an error that
 * is not its own assertion, and the run keeps no log, as it may hold the typed password. Only the error's
 * class and the step's number and command type are said.
 */
function sayFailure(folder: string, label: string, deps: Deps): void {
  const { read, tree } = deps;
  if (read === undefined || tree === undefined || !deps.exists(folder)) return;
  const files = tree(folder);
  const errors = files
    .filter((file) => basename(file) === 'maestro.log')
    .flatMap((file) => read(join(folder, file)).match(ERROR_CLASS) ?? []);
  const steps = files.flatMap((file) => {
    const [, where, step] = STEP_PICTURE.exec(file) ?? [];
    return step === undefined ? [] : [`${where ?? ''}${step}`];
  });
  deps.log(
    `ios-sim-run: ${label}: errors ${[...new Set(errors)].join(', ') || 'none named'}; ` +
      `steps ${steps.join(', ') || 'none saved'}`,
  );
}

interface DeviceResult {
  label: string;
  name: string;
  udid?: string;
  contentSize?: string;
  maestro: 'passed' | 'failed' | 'not run';
  video?: string;
  screenshot?: string;
  junit?: string;
  error?: string;
}

async function runDevice(
  plan: DevicePlan & { steps?: Step[] },
  context: { options: RunOptions; runtime: Runtime; app: string; sha: string },
  deps: Deps,
): Promise<DeviceResult> {
  const { options, runtime, app, sha } = context;
  const files = artefacts(options.out, options.junit, sha, plan.label);
  const simctl = (args: string[], what = args[0] ?? ''): string => {
    const result = deps.run('xcrun', ['simctl', ...args]);
    if (result.status !== 0) {
      fail(
        `${plan.label}: xcrun simctl ${what} failed (exit ${String(result.status)}): ${result.stderr.trim()}`,
      );
    }
    return result.stdout.trim();
  };
  const udid = simctl(['create', `CoUSJ ${plan.label}`, plan.typeId, runtime.identifier]);
  const result: DeviceResult = { label: plan.label, name: plan.name, udid, maestro: 'not run' };
  try {
    simctl(['bootstatus', udid, '-b']);
    if (plan.contentSize !== undefined) simctl(['ui', udid, 'content_size', plan.contentSize]);
    result.contentSize = simctl(['ui', udid, 'content_size']);
    if (plan.contentSize !== undefined && result.contentSize !== plan.contentSize) {
      fail(
        `${plan.label}: the text size is ${result.contentSize}, not ${plan.contentSize} (the content_size check)`,
      );
    }
    simctl(['install', udid, app]);
    const recording = options.record ? deps.record(udid, files.video) : undefined;
    try {
      const flows = deps.flows ?? join(repoRoot, 'e2e/maestro');
      // The staging runs' screenshots: Maestro 2.11 writes them in its debug folder, one per flow here.
      // On the About run, Maestro's log says which kind of stop it saw (issue #74).
      const debug = (args: string[], name: string): string[] => [
        ...args,
        '--debug-output',
        `${options.out}/debug/${slug(plan.label)}-${name}`,
        '--flatten-debug-output',
      ];
      const calls =
        plan.steps === undefined
          ? [debug(maestroArgs(udid, options.suite, files.junit, sha, flows), 'suite')]
          : plan.steps.map((step, index) => {
              const name = `${String(index + 1)}-${slug(step.flow)}`;
              const junit = files.junit.replace(/\.xml$/, `-${name}.xml`);
              const env = textEnv(plan.contentSize, step.env);
              const told = env === undefined ? step : { ...step, env };
              return debug(stepArgs(udid, flows, told, junit, sha), name);
            });
      // Every flow runs, whatever the one before it did.
      const failed: string[][] = [];
      for (const args of calls) {
        const folder = args[args.indexOf('--debug-output') + 1] ?? '';
        const before = new Set(reportNames(deps));
        if (deps.run(deps.maestro ?? 'maestro', args).status === 0) continue;
        failed.push(args);
        if (options.variant !== undefined) {
          try {
            sayFailure(folder, plan.label, deps);
          } catch (error) {
            deps.log(
              `ios-sim-run: ${plan.label}: the failure could not be read: ${(error as Error).message}`,
            );
          }
        }
        try {
          await keepReports(app, before, options.out, deps);
        } catch (error) {
          deps.log(`ios-sim-run: no crash report kept: ${(error as Error).message}`);
        }
      }
      result.maestro = failed.length === 0 ? 'passed' : 'failed';
      result.junit = files.junit;
      if (failed.length > 0 && options.variant === undefined) {
        try {
          keepLog(udid, app, files.screenshot.replace(/png$/, 'log'), deps);
        } catch (error) {
          deps.log(`ios-sim-run: no simulator log kept: ${(error as Error).message}`);
        }
      }
      simctl(['io', udid, 'screenshot', files.screenshot]);
      result.screenshot = files.screenshot;
    } finally {
      await recording?.stop();
      if (recording !== undefined) result.video = files.video;
    }
  } finally {
    deps.run('xcrun', ['simctl', 'shutdown', udid]);
    deps.run('xcrun', ['simctl', 'delete', udid]);
  }
  return result;
}

/** Boots, installs, tests and records on every device; 0 when every device passed the suite. */
export async function runLane(options: RunOptions, sha: string, deps: Deps): Promise<number> {
  const notes: string[] = [];
  let runtime: Runtime;
  let plans: (DevicePlan & { steps?: Step[] })[];
  let app: string;
  try {
    app = findApp(options.app, deps.list);
    const privacy = checkPrivacyManifest(app, deps.exists);
    if (privacy !== null) {
      deps.log(privacy);
      return 1;
    }
    const listed = deps.run('xcrun', ['simctl', 'list', 'runtimes', '--json']);
    const picked = pickRuntime(listed.stdout, options.runtime);
    runtime = picked.runtime;
    if (picked.note !== undefined) notes.push(picked.note);
    const passes = RUNS[options.suite];
    plans =
      passes === undefined
        ? planDevices(options.devices, runtime)
        : passes.flatMap((pass) =>
            planDevices([pass.device], runtime).map((plan) => ({
              ...plan,
              steps: pass.steps,
              ...(pass.name === undefined ? {} : { label: `${plan.label} ${pass.name}` }),
              ...(pass.contentSize === undefined
                ? {}
                : { contentSize: pass.contentSize, label: `${plan.label} large text` }),
            })),
          );
    for (const plan of plans) if (plan.note !== undefined) notes.push(plan.note);
  } catch (error) {
    deps.log((error as Error).message);
    return 1;
  }
  for (const note of notes) deps.log(`ios-sim-run: ${note}`);
  const devices: DeviceResult[] = [];
  for (const plan of plans) {
    try {
      devices.push(await runDevice(plan, { options, runtime, app, sha }, deps));
    } catch (error) {
      const message = (error as Error).message;
      deps.log(message);
      devices.push({ label: plan.label, name: plan.name, maestro: 'not run', error: message });
    }
  }
  const summary = {
    commit: sha,
    app,
    suite: options.suite,
    runtime: runtime.version,
    runtimeId: runtime.identifier,
    notes,
    devices,
  };
  deps.writeFile(`${options.out}/${sha}-summary.json`, `${JSON.stringify(summary, null, 2)}\n`);
  return devices.every((device) => device.maestro === 'passed') ? 0 : 1;
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.mode === 'check-xcode') {
    const version = spawnSync('xcodebuild', ['-version'], { encoding: 'utf8' });
    const error = checkXcode(version.stdout, options.xcode);
    if (error !== null) throw new Error(error.replace(/^ios-sim-run: /, ''));
    console.log(`ios-sim-run: ${version.stdout.split('\n')[0] ?? ''} selected (ADR 0003)`);
    return;
  }
  const head = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout;
  const sha = shortSha(process.env['CM_COMMIT'] || head);
  mkdirSync(options.out, { recursive: true });
  mkdirSync(dirname(options.junit), { recursive: true });
  let maestro = process.env['MAESTRO_BIN'];
  if (maestro === undefined || maestro === '') {
    maestro = await installMaestro(
      join(homedir(), '.cache', 'cousj-tools', `maestro-${MAESTRO.version}`),
      {
        exists: existsSync,
        download: async (url) => {
          const response = await fetch(url);
          return { status: response.status, data: new Uint8Array(await response.arrayBuffer()) };
        },
        mkdir: (path) => {
          mkdirSync(path, { recursive: true });
        },
        writeFile: (path, data) => {
          writeFileSync(path, data);
        },
        unzip: (zip, dir) =>
          spawnSync('ditto', ['-x', '-k', zip, dir], { stdio: 'inherit' }).status,
      },
    );
  }
  const bin = maestro;
  const env = maestroEnv(process.env);
  const deps: Deps = {
    maestro: bin,
    flows: flowsDir(options.variant, options.out),
    run(command, args) {
      const result = spawnSync(command, args, {
        encoding: 'utf8',
        env,
        maxBuffer: 64 * 1024 * 1024,
        // A `log show` that hangs would use up the build's minutes.
        ...(args.includes('spawn') ? { timeout: 120_000 } : {}),
        // Maestro's own output goes straight to the build log.
        stdio: command === bin ? 'inherit' : 'pipe',
      });
      // With stdio inherit, Node leaves stdout and stderr null whatever the types say.
      const text = (value: string | null): string => value ?? '';
      return { status: result.status, stdout: text(result.stdout), stderr: text(result.stderr) };
    },
    record(udid, file) {
      const child = spawn(
        'xcrun',
        ['simctl', 'io', udid, 'recordVideo', '--codec=h264', '--force', file],
        {
          stdio: 'inherit',
        },
      );
      return {
        stop: () =>
          new Promise<void>((resolve) => {
            if (child.exitCode !== null) {
              resolve();
              return;
            }
            child.once('exit', () => {
              resolve();
            });
            child.kill('SIGINT');
          }),
      };
    },
    crashReports: join(homedir(), 'Library/Logs/DiagnosticReports'),
    copy: copyFileSync,
    sleep: (ms) =>
      new Promise((resolve) => {
        setTimeout(resolve, ms);
      }),
    exists: existsSync,
    list: (dir) => readdirSync(dir),
    read: (path) => readFileSync(path, 'utf8'),
    tree: (dir) => readdirSync(dir, { recursive: true, encoding: 'utf8' }),
    writeFile: (path, text) => {
      writeFileSync(path, text);
    },
    log: (line) => {
      console.log(line);
    },
  };
  process.exitCode = await runLane(options, sha, deps);
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(`ios-sim-run: ${(error as Error).message.replace(/^ios-sim-run: /, '')}`);
    process.exit(1);
  });
}
