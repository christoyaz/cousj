// `pnpm demo:reset --target local [--ago <minutes>]` (design 02 §14.2; B23 part a3): resets the local database (migrations and the
// reference seed), puts back the local sign-in and Realtime settings a reset wipes (as pnpm dev:up does), then
// loads the demo seed of tools/seed/seed.ts, dated from this moment. Local only: staging's reset is a script on the
// host (infra/scripts/demo-reset.sh, run by the student), so every other target is refused before anything runs.
// Each step has a time limit.
import { execFileSync } from 'node:child_process';
import { bounded, limitMessage } from '../checks/lib/bounded.ts';
import { repoRoot } from '../checks/lib/repo.ts';
import { DB_CONTAINER } from '../security/db.ts';
import { demoScript } from './seed.ts';

export interface ResetStep {
  label: string;
  file: string;
  args: string[];
  limitMs: number;
}

/** How far back `--ago` may date the demo: half a day. */
const AGO_MAX_MIN = 720;

/** `--ago <minutes>`: date the demo that long ago, so today's trip is already under way (day-05); 0 without it. */
export function parseAgo(argv: readonly string[]): number {
  const at = argv.indexOf('--ago');
  if (at === -1) return 0;
  if (argv.indexOf('--ago', at + 1) !== -1) throw new Error('demo:reset: give one --ago only');
  const value = argv[at + 1] ?? '';
  if (!/^\d+$/.test(value) || Number(value) > AGO_MAX_MIN) {
    throw new Error(`demo:reset: --ago takes whole minutes, 0 to ${String(AGO_MAX_MIN)}`);
  }
  return Number(value);
}

/** `--today-in <seconds>`: when today's trip leaves, in place of the demo's own time; nothing without it. */
export function parseTodayIn(argv: readonly string[]): number | undefined {
  const at = argv.indexOf('--today-in');
  if (at === -1) return undefined;
  const value = argv[at + 1] ?? '';
  if (!/^\d+$/.test(value) || Number(value) >= 86_400) {
    throw new Error('demo:reset: --today-in takes whole seconds, under a day');
  }
  return Number(value);
}

/** The one accepted target; anything else throws with the reason. */
export function parseTarget(argv: readonly string[]): 'local' {
  parseAgo(argv);
  parseTodayIn(argv);
  const targets: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg === '--target') {
      targets.push(argv[i + 1] ?? '');
      i += 1;
    } else if (arg === '--ago' || arg === '--today-in') {
      i += 1;
    } else if (arg.startsWith('--target=')) {
      targets.push(arg.slice('--target='.length));
    } else {
      throw new Error(
        `demo:reset: unknown argument ${arg}; they are --target local, --ago <minutes> and --today-in <seconds>`,
      );
    }
  }
  if (targets.length === 0) throw new Error('demo:reset: say where: --target local');
  if (targets.length > 1) throw new Error('demo:reset: give one --target only');
  const target = targets[0];
  if (target === 'local') return 'local';
  if (target === 'staging') {
    throw new Error(
      'demo:reset: --target staging is not run from here: it is infra/scripts/demo-reset.sh on the staging host (sudo /opt/cousj/bin/demo-reset.sh; docs/runbooks/demo-reset.md), by the student',
    );
  }
  throw new Error(
    `demo:reset: target ${String(target)} refused; the demo seed never leaves local and staging`,
  );
}

/** The commands before the load, each run with Node itself (no shell), all against the local stack. */
export function resetSteps(root: string, node: string): ResetStep[] {
  return [
    {
      label: 'supabase db reset',
      file: node,
      args: [`${root}/node_modules/supabase/dist/supabase.js`, 'db', 'reset', '--local'],
      limitMs: 5 * 60_000,
    },
    {
      label: 'auth-gucs',
      file: node,
      args: [`${root}/tools/keycloak/auth-gucs.ts`],
      limitMs: 3 * 60_000,
    },
    {
      label: 'realtime tenant',
      file: node,
      args: [`${root}/tools/realtime/tenant.ts`],
      limitMs: 3 * 60_000,
    },
  ];
}

/**
 * The demo's legal texts on the local database (B43): their migrations publish nothing here, since nothing sets app.env
 * locally, and a new member cannot finish the first run without them. The setting lasts this session only; each
 * statement is its own transaction, so the two notices do not share a publication time.
 */
export const LEGAL_TEXTS_SQL = `set app.env = 'local';
select private.publish_demo_legal_texts();
select private.publish_demo_privacy_v2();
select private.publish_demo_privacy_v3();
select private.publish_demo_privacy_v4();
select private.publish_demo_privacy_v5();
select private.publish_demo_privacy_v6();
`;

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  let agoMin: number;
  let todayInS: number | undefined;
  try {
    parseTarget(process.argv.slice(2));
    agoMin = parseAgo(process.argv.slice(2));
    todayInS = parseTodayIn(process.argv.slice(2));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 2;
    return;
  }
  for (const step of resetSteps(repoRoot.replace(/[\\/]$/, ''), process.execPath)) {
    const run = await bounded(step.file, step.args, {
      label: step.label,
      limitMs: step.limitMs,
      cwd: repoRoot,
    });
    if (run.timedOut) {
      console.error(limitMessage(step.label, step.limitMs));
      process.exitCode = 1;
      return;
    }
    if (run.status !== 0) {
      console.error(`demo:reset: ${step.label} failed (exit ${String(run.status)})\n${run.stderr}`);
      process.exitCode = 1;
      return;
    }
    console.log(`demo:reset: ${step.label} done`);
  }
  // Before the seed: a publish clears every first-run stamp, and the seed's members are stamped after it.
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      DB_CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-qAt',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    {
      input: LEGAL_TEXTS_SQL,
      encoding: 'utf8',
      timeout: 60_000,
      stdio: ['pipe', 'ignore', 'inherit'],
    },
  );
  console.log('demo:reset: the demo charter and privacy notice are published');
  const now = new Date(Date.now() - agoMin * 60_000);
  // The local database's container only (tools/security/db.ts), one transaction, stopped after 2 min.
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      DB_CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-qAt',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    {
      input: demoScript(now, undefined, todayInS === undefined ? {} : { todayInS }),
      encoding: 'utf8',
      timeout: 120_000,
      stdio: ['pipe', 'ignore', 'inherit'],
    },
  );
  console.log(`demo:reset: the demo seed is loaded, dated from ${now.toISOString()}`);
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
