// The Android lane's flow runner (design 09 §4.11, §5.6; B21). It runs the flows of e2e/maestro tagged with a suite,
// one `maestro test` each, on the running emulator: a failed flow is run once more when --retry 1 (a pass then is
// flaky), --record films every attempt with adb, and a flow listed in e2e/maestro/quarantine.yaml is run and
// reported but never fails the run. It writes <out>/junit/, <out>/debug/, <out>/video/ and <out>/flaky.json.
// Maestro is MAESTRO_BIN, else the pinned 2.11.0 downloaded once and checked (ADR 0007). Linux.
// Usage: node tools/ci/maestro-run.ts --suite <tag> [--retry 0|1] [--record] [--out <folder>]
import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parse, parseAllDocuments } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';
import { installMaestro, MAESTRO, maestroEnv } from './ios-sim-run.ts';

const MAX_QUARANTINED = 2;
/** adb's screen recorder stops itself after three minutes. */
const VIDEO_LIMIT_S = '180';

export interface Flow {
  /** The path below e2e/maestro, with forward slashes. */
  file: string;
  tags: string[];
}

export interface Options {
  suite: string;
  retry: 0 | 1;
  record: boolean;
  out: string;
}

export interface Quarantined {
  flow: string;
  issue: number;
  date: string;
}

export interface Outcome {
  exitCode: 0 | 1;
  passed: string[];
  failed: string[];
  flaky: string[];
  /** Quarantined flows that failed. */
  quarantined: string[];
}

const fail = (message: string): never => {
  throw new Error(`maestro-run: ${message}`);
};

export function parseArgs(argv: string[]): Options {
  const options: Options = { suite: '', retry: 0, record: false, out: 'out' };
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i];
    if (name === '--record') {
      options.record = true;
      continue;
    }
    const value = argv[++i] ?? '';
    if (name === '--suite' && /^[a-zA-Z0-9:-]+$/.test(value)) options.suite = value;
    else if (name === '--retry' && (value === '0' || value === '1'))
      options.retry = value === '1' ? 1 : 0;
    else if (name === '--out' && value !== '') options.out = value;
    else fail(`unknown argument or value: ${String(name)} ${value}`);
  }
  if (options.suite === '') fail('name the suite: --suite <tag>');
  return options;
}

/** Every flow below `folder` except the sub-flows of common/ and the workspace file, with its header's tags. */
export function readFlows(folder: string): Flow[] {
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter(
      (file) =>
        file.endsWith('.yaml') &&
        !file.startsWith('common/') &&
        file !== 'config.yaml' &&
        file !== 'quarantine.yaml',
    )
    .sort()
    .map((file) => {
      const [header] = parseAllDocuments(readFileSync(join(folder, file), 'utf8'));
      const tags = (header?.toJS() as { tags?: unknown } | undefined)?.tags;
      return { file, tags: Array.isArray(tags) ? tags.map(String) : [] };
    });
}

export function parseQuarantine(text: string, flows: readonly Flow[]): Quarantined[] {
  const document = parse(text) as { quarantine?: unknown } | null;
  const list = document?.quarantine;
  if (!Array.isArray(list)) return fail('quarantine.yaml must hold a list named quarantine');
  if (list.length > MAX_QUARANTINED)
    fail(`at most ${String(MAX_QUARANTINED)} flows may be in quarantine (09 §4.11)`);
  return list.map((entry: unknown) => {
    const { flow, issue, date } = (entry ?? {}) as Partial<Record<keyof Quarantined, unknown>>;
    if (
      typeof flow !== 'string' ||
      typeof issue !== 'number' ||
      !Number.isInteger(issue) ||
      issue < 1 ||
      typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    )
      return fail('a quarantine entry is { flow, issue, date: yyyy-mm-dd }');
    if (!flows.some((f) => f.file === flow)) fail(`quarantine.yaml names no flow: ${flow}`);
    return { flow, issue, date };
  });
}

export function runSuite(input: {
  flows: readonly Flow[];
  suite: string;
  retry: 0 | 1;
  quarantine: readonly Quarantined[];
  /** One run of a flow; true when it passed. */
  attempt: (file: string, number: number) => boolean;
}): Outcome {
  const selected = input.flows.filter((f) => f.tags.includes(input.suite));
  if (selected.length === 0) fail(`no flow is tagged ${input.suite}`);
  const outcome: Outcome = { exitCode: 0, passed: [], failed: [], flaky: [], quarantined: [] };
  for (const { file } of selected) {
    let passed = input.attempt(file, 1);
    if (!passed && input.retry === 1) {
      passed = input.attempt(file, 2);
      if (passed) outcome.flaky.push(file);
    }
    if (passed) outcome.passed.push(file);
    else if (input.quarantine.some((q) => q.flow === file)) outcome.quarantined.push(file);
    else outcome.failed.push(file);
  }
  outcome.exitCode = outcome.failed.length === 0 ? 0 : 1;
  return outcome;
}

/* v8 ignore start -- @preserve: the process, adb and Maestro wiring, which only a run on an emulator proves */
async function maestroBinary(): Promise<string> {
  const given = process.env['MAESTRO_BIN'];
  if (given !== undefined && given !== '') return given;
  return installMaestro(join(homedir(), '.cache', 'cousj-tools', `maestro-${MAESTRO.version}`), {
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
    unzip: (zip, dir) => spawnSync('unzip', ['-q', zip, '-d', dir], { stdio: 'inherit' }).status,
  });
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const folder = join(repoRoot, 'e2e/maestro');
  const flows = readFlows(folder);
  const quarantine = parseQuarantine(readFileSync(join(folder, 'quarantine.yaml'), 'utf8'), flows);
  const maestro = await maestroBinary();
  const out = resolve(options.out);
  for (const name of ['junit', 'debug', 'video']) mkdirSync(join(out, name), { recursive: true });

  const recordings: { name: string; remote: string }[] = [];
  const attempt = (file: string, number: number): boolean => {
    const name = `${file.replace(/\.yaml$/, '').replaceAll('/', '-')}-${String(number)}`;
    const remote = `/sdcard/${name}.mp4`;
    const recorder = options.record
      ? spawn('adb', ['shell', 'screenrecord', '--time-limit', VIDEO_LIMIT_S, remote], {
          stdio: 'ignore',
        })
      : undefined;
    const result = spawnSync(
      maestro,
      [
        'test',
        '--format',
        'junit',
        '--output',
        join(out, 'junit', `${name}.xml`),
        '--debug-output',
        join(out, 'debug', name),
        join(folder, file),
      ],
      { env: maestroEnv(process.env), stdio: 'inherit', timeout: 600_000 },
    );
    if (recorder !== undefined) {
      // SIGINT lets the recorder close its file; it is pulled after the whole suite.
      spawnSync('adb', ['shell', 'pkill', '-INT', 'screenrecord']);
      recordings.push({ name, remote });
    }
    return result.status === 0;
  };

  const outcome = runSuite({
    flows,
    suite: options.suite,
    retry: options.retry,
    quarantine,
    attempt,
  });
  if (recordings.length > 0) await sleep(3000);
  for (const { name, remote } of recordings)
    spawnSync('adb', ['pull', remote, join(out, 'video', `${name}.mp4`)], { stdio: 'inherit' });

  writeFileSync(join(out, 'flaky.json'), `${JSON.stringify(outcome, null, 2)}\n`);
  const report = [
    `Suite ${options.suite}: ${String(outcome.passed.length)} passed, ${String(outcome.failed.length)} failed`,
    ...outcome.failed.map((f) => `FAILED ${f}`),
    ...outcome.flaky.map((f) => `FLAKY ${f} (passed on the second run)`),
    ...outcome.quarantined.map((f) => `QUARANTINED ${f} (failed)`),
  ].join('\n');
  console.log(report);
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary !== undefined)
    appendFileSync(summary, `### Android flows\n\n\`\`\`\n${report}\n\`\`\`\n`);
  process.exitCode = outcome.exitCode;
}

if (import.meta.main) await main();
/* v8 ignore stop -- @preserve */
