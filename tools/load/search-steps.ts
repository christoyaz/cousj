// B101: the stepped first-search run on our staging host (Christo, 24 Dec 2026): 5 members search at once, then 10,
// then 20, then the same 20 again, with a quiet spell between the first steps, so the cost of a first search and what
// bends under a burst can be read from one run. `COUSJ_STEPS_GO=yes COUSJ_LOAD_APIKEY=<public key> node
// tools/load/search-steps.ts --api https://api.cousj-staging.duckdns.org --tokens <file> [--idle 30..300]`.
// It refuses everything but our staging API (compared whole), a quiet hour (the runner's backup and nightly windows),
// a token file inside the repository, fewer than 20 members and any member who is not an invented demo persona
// (staff personas never are). One search per member per step, to the search-trips function as the app does; no
// redirect is followed; the run stops after a step with more than 1 % of 10 or more answers not a 200. It prints times
// and counts only, never a token, a key or a member's name. Whoever starts it reads the deploy workflow first and has
// told Christo the start time (docs/runbooks/load-test.md).
import { readFileSync } from 'node:fs';
import { assertOutsideRepository } from './paths.ts';
import { beirutTomorrow, quietWindow } from './run.ts';
import { STAGING_API, personaNames } from './tokens.ts';

/** Members searching at once in each step; the last step repeats the 20 for the warm reading. */
export const STEP_SIZES = [5, 10, 20, 20] as const;
const LABELS = [
  'step 1: 5 at once',
  'step 2: 10 at once',
  'step 3: 20 at once',
  'step 4: 20 again',
];
/** The quiet spell after steps 1 and 2 (the server's workers and connections settle again); 10 s before the repeat. */
export const IDLE_SECONDS = 150;
const REPEAT_GAP_SECONDS = 10;
const REQUEST_TIMEOUT_MS = 10_000;

export interface SearchArgs {
  api: string;
  tokens: string;
  idle: number;
}

export function parseSearchArgs(argv: readonly string[]): SearchArgs {
  let api: string | undefined;
  let tokens: string | undefined;
  let idle = IDLE_SECONDS;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--api') api = argv[(i += 1)];
    else if (arg === '--tokens') tokens = argv[(i += 1)];
    else if (arg === '--idle') {
      const typed = argv[(i += 1)] ?? '';
      idle = /^\d{2,3}$/.test(typed) ? Number(typed) : 0;
      if (idle < 30 || idle > 300)
        throw new Error('--idle is a whole number of seconds from 30 to 300');
    } else throw new Error(`unknown argument ${String(arg)}`);
  }
  if (api === undefined) throw new Error('--api is required (our staging API)');
  if (tokens === undefined)
    throw new Error('--tokens <file> is required (node tools/load/tokens.ts)');
  return { api, tokens, idle };
}

export interface SearchPlan {
  api: string;
  key: string;
  members: { user: string; token: string }[];
  searchDate: string;
  idleSeconds: number;
}

export function planSearchSteps(
  options: SearchArgs,
  env: Record<string, string | undefined>,
  now: Date,
  readFile: (path: string) => string = (path) => readFileSync(path, 'utf8'),
): SearchPlan {
  if (env['COUSJ_STEPS_GO'] !== 'yes')
    throw new Error(
      'COUSJ_STEPS_GO=yes is required (set only after the coordinator and Christo said go)',
    );
  const key = env['COUSJ_LOAD_APIKEY'];
  if (key === undefined || key === '')
    throw new Error('COUSJ_LOAD_APIKEY is not set (the public key)');
  if (options.api !== STAGING_API) throw new Error('--api must be our staging API, exactly');
  const quiet = quietWindow(now);
  if (quiet !== null) throw new Error(`no run against staging now: ${quiet}`);
  const path = assertOutsideRepository(options.tokens, 'the token file');
  const rows = JSON.parse(readFile(path)) as unknown;
  if (
    !Array.isArray(rows) ||
    rows.length < 20 ||
    !rows.every((r: unknown) => {
      const row = r as { user?: unknown; token?: unknown };
      return typeof row.user === 'string' && typeof row.token === 'string';
    })
  )
    throw new Error('the token file needs 20 members (node tools/load/tokens.ts --count 20)');
  const members = (rows as { user: string; token: string }[]).slice(0, 20);
  const invented = personaNames(40);
  if (!members.every((m) => invented.includes(m.user)))
    throw new Error('a member in the token file is not an invented member of the demo');
  return {
    api: options.api,
    key,
    members,
    searchDate: beirutTomorrow(now),
    idleSeconds: options.idle,
  };
}

export type Fetcher = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<{ status: number; json: () => Promise<unknown> }>;

export interface StepResult {
  label: string;
  n: number;
  start: string;
  end: string;
  ms: number[];
  by: Record<string, number>;
  stopped: boolean;
}

export interface Deps {
  fetcher: Fetcher;
  now: () => Date;
  sleep: (seconds: number) => Promise<void>;
}

const clockOf = (d: Date): string => `${d.toISOString().slice(11, 23)}Z`;

export async function runSearchSteps(planned: SearchPlan, deps: Deps): Promise<StepResult[]> {
  const headers = (token: string): Record<string, string> => ({
    apikey: planned.key,
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  });
  const first = planned.members[0];
  if (first === undefined) throw new Error('no members');
  const campuses = (await (
    await deps.fetcher(`${planned.api}/rest/v1/campuses?select=id,code`, {
      method: 'GET',
      headers: headers(first.token),
    })
  ).json()) as { id: string; code: string }[];
  const campus = campuses.find((c) => c.code === 'CFDSS');
  if (campus === undefined) throw new Error('the campus list has no CFDSS');
  const body = JSON.stringify({
    direction: 'to_campus',
    campus_id: campus.id,
    pin: { lat: 33.915, lng: 35.585 },
    local_date: planned.searchDate,
    local_time: '07:50',
  });
  const results: StepResult[] = [];
  for (const [index, n] of STEP_SIZES.entries()) {
    const start = clockOf(deps.now());
    const answers = await Promise.all(
      planned.members.slice(0, n).map(async (member) => {
        const t0 = performance.now();
        try {
          const response = await deps.fetcher(`${planned.api}/functions/v1/search-trips`, {
            method: 'POST',
            headers: headers(member.token),
            body,
          });
          const parsed = (await response.json().catch(() => ({}))) as {
            mode?: string;
            code?: string;
          };
          return {
            ms: Math.round(performance.now() - t0),
            status: response.status,
            note: parsed.mode ?? parsed.code ?? '',
          };
        } catch (error) {
          return {
            ms: Math.round(performance.now() - t0),
            status: 0,
            note: error instanceof Error ? error.name : 'error',
          };
        }
      }),
    );
    const end = clockOf(deps.now());
    const by: Record<string, number> = {};
    for (const a of answers) {
      const k = `${String(a.status)}${a.note === '' ? '' : `:${a.note}`}`;
      by[k] = (by[k] ?? 0) + 1;
    }
    const wrong = answers.filter((a) => a.status !== 200).length;
    const stopped = n >= 10 && wrong / n > 0.01;
    results.push({
      label: LABELS[index] ?? `step ${String(index + 1)}`,
      n,
      start,
      end,
      ms: answers.map((a) => a.ms).sort((a, b) => a - b),
      by,
      stopped,
    });
    if (stopped || index === STEP_SIZES.length - 1) break;
    await deps.sleep(index < 2 ? planned.idleSeconds : REPEAT_GAP_SECONDS);
  }
  return results;
}

export function formatStep(s: StepResult): string {
  const mid = s.ms[Math.floor(s.n / 2)] ?? 0;
  return (
    `${s.label.padEnd(20)} start ${s.start} end ${s.end} n=${String(s.n)} min ${String(s.ms[0])} median ${String(mid)} ` +
    `max ${String(s.ms[s.n - 1])} ${JSON.stringify(s.by)}${s.stopped ? ' STOPPED: more than 1 % not a 200' : ''}\n` +
    `  all ms: ${s.ms.join(' ')}`
  );
}

async function main(): Promise<void> {
  try {
    const planned = planSearchSteps(
      parseSearchArgs(process.argv.slice(2)),
      process.env,
      new Date(),
    );
    const fetcher: Fetcher = (url, init) =>
      fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const out = await runSearchSteps(planned, {
      fetcher,
      now: () => new Date(),
      sleep: (s) => new Promise((resolve) => setTimeout(resolve, s * 1000)),
    });
    for (const step of out) process.stdout.write(`${formatStep(step)}\n`);
    if (out.some((s) => s.stopped)) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(
      `search-steps: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}

if (import.meta.main) await main();
