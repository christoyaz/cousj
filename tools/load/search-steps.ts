// B101: the stepped first-search run on our staging host (Christo, 24 Dec 2026): 5 members search at once, then 10,
// then 20, then the same 20 again, with a quiet spell between the first steps, so the cost of a first search and what
// bends under a burst can be read from one run. `COUSJ_STEPS_GO=yes COUSJ_LOAD_APIKEY=<public key> node
// tools/load/search-steps.ts --api https://api.cousj-staging.duckdns.org --tokens <file> [--idle 30..300]`.
// It refuses everything but our staging API (compared whole), a quiet hour (the runner's backup and nightly windows),
// a token file inside the repository, fewer than 20 members and any member who is not an invented demo persona
// (staff personas never are). One search per member per step, to the search-trips function as the app does; no
// redirect is followed; the run stops when, over the whole run so far (from 10 answers), more than 1 % were not a
// good 200 with a results list, when a whole step failed, or when a whole step returned no trip (the demo has none for
// tomorrow: reset it first). It prints times and counts only, never a token, a key or a member's name. Whoever starts
// it reads the deploy workflow first and has told Christo the start time (docs/runbooks/load-test.md).
import { lstatSync, readFileSync, rmSync } from 'node:fs';
import { assertOutsideRepository } from './paths.ts';
import { beirutTomorrow, quietWindow } from './run.ts';
import { STAGING_API, personaNames } from './tokens.ts';

/** A refusal this tool raises itself: its text is fixed and safe to print (nothing from a file, a header or a server). */
export class RunRefused extends Error {}

/** Members searching at once in each step; the last step repeats the 20 for the warm reading. */
export const STEP_SIZES = [5, 10, 20, 20] as const;
const LABELS = [
  'step 1: 5 at once',
  'step 2: 10 at once',
  'step 3: 20 at once',
  'step 4: 20 again',
];
const REQUEST_TIMEOUT_MS = 10_000;
/** The quiet spell after steps 1 and 2 (the server's workers and connections settle again); 10 s before the repeat. */
export const IDLE_SECONDS = 150;
const REPEAT_GAP_SECONDS = 10;
/** Slack for the requests themselves and the clock, on top of the planned waits, when checking the run's end. */
const RUN_MARGIN_SECONDS = 40;
const TOKEN_FORMAT = /^[\w-]+\.[\w-]+\.[\w-]+$/;
const KEY_FORMAT = /^[\w.-]+$/;

/** The public key: not a secret key, and a JWT only with the `anon` role (the key the app itself carries). */
function isPublicKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return false;
  const parts = key.split('.');
  if (parts.length !== 3) return true;
  try {
    const claims = JSON.parse(Buffer.from(parts[1] ?? '', 'base64url').toString('utf8')) as {
      role?: unknown;
    };
    return claims.role === undefined || claims.role === 'anon';
  } catch {
    return true;
  }
}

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
        throw new RunRefused('--idle is a whole number of seconds from 30 to 300');
    } else {
      // Only a plain flag name is echoed: a stray argument may be a pasted token.
      throw new RunRefused(
        /^--[a-z-]{1,20}$/.test(String(arg))
          ? `unknown argument ${String(arg)}`
          : 'unknown argument',
      );
    }
  }
  if (api === undefined) throw new RunRefused('--api is required (our staging API)');
  if (tokens === undefined)
    throw new RunRefused('--tokens <file> is required (node tools/load/tokens.ts)');
  return { api, tokens, idle };
}

export interface SearchPlan {
  api: string;
  /** The token file (outside the repository): the tool deletes it when the run is over. */
  tokens: string;
  key: string;
  members: { user: string; token: string }[];
  searchDate: string;
  idleSeconds: number;
}

/** Seconds the run takes at the most: the waits between its steps plus a margin for the requests. */
export function runSeconds(idleSeconds: number): number {
  return 2 * idleSeconds + REPEAT_GAP_SECONDS + RUN_MARGIN_SECONDS;
}

export function planSearchSteps(
  options: SearchArgs,
  env: Record<string, string | undefined>,
  now: Date,
  readFile: (path: string) => string = (path) => readFileSync(path, 'utf8'),
): SearchPlan {
  if (env['COUSJ_STEPS_GO'] !== 'yes')
    throw new RunRefused(
      'COUSJ_STEPS_GO=yes is required (set only after the coordinator and Christo said go)',
    );
  const key = env['COUSJ_LOAD_APIKEY'];
  if (key === undefined || !KEY_FORMAT.test(key) || !isPublicKey(key))
    throw new RunRefused('COUSJ_LOAD_APIKEY is not set, or is not the public key as one word');
  if (options.api !== STAGING_API) throw new RunRefused('--api must be our staging API, exactly');
  const quiet = quietWindow(now);
  if (quiet !== null) throw new RunRefused(`no run against staging now: ${quiet}`);
  // The run lasts minutes: its end must be outside the windows too, or it would slide into one.
  const reaching = quietWindow(new Date(now.getTime() + runSeconds(options.idle) * 1000));
  if (reaching !== null)
    throw new RunRefused(
      `the run would reach a window where staging must be left alone: ${reaching}`,
    );
  let path: string;
  try {
    path = assertOutsideRepository(options.tokens, 'the token file');
  } catch (error) {
    // paths.ts words these refusals itself and puts no path or text of the file in them.
    throw new RunRefused(error instanceof Error ? error.message : 'the token file path is refused');
  }
  let rows: unknown;
  try {
    rows = JSON.parse(readFile(path));
  } catch {
    throw new RunRefused('the token file could not be read or is not valid JSON');
  }
  const valid = (r: unknown): r is { user: string; token: string } => {
    if (typeof r !== 'object' || r === null) return false;
    const row = r as { user?: unknown; token?: unknown };
    return (
      typeof row.user === 'string' && typeof row.token === 'string' && TOKEN_FORMAT.test(row.token)
    );
  };
  if (!Array.isArray(rows) || rows.length < 20 || !rows.every(valid))
    throw new RunRefused(
      'the token file needs 20 members with tokens (node tools/load/tokens.ts --count 20)',
    );
  const members = (rows as { user: string; token: string }[]).slice(0, 20);
  if (
    new Set(members.map((m) => m.user)).size !== 20 ||
    new Set(members.map((m) => m.token)).size !== 20
  )
    throw new RunRefused('the token file needs 20 different members');
  const invented = personaNames(40);
  if (!members.every((m) => invented.includes(m.user)))
    throw new RunRefused('a member in the token file is not an invented member of the demo');
  return {
    api: options.api,
    tokens: path,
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
  /** How many answers returned at least one trip: an empty search does less work, so its time says little. */
  withRows: number;
  stopped: boolean;
}

export interface Deps {
  fetcher: Fetcher;
  now: () => Date;
  sleep: (seconds: number) => Promise<void>;
  log: (text: string) => void;
}

export interface RunOutcome {
  steps: StepResult[];
  /** Why the run did not go on (a quiet window began), or null. */
  halted: string | null;
}

const clockOf = (d: Date): string => `${d.toISOString().slice(11, 23)}Z`;

export async function runSearchSteps(planned: SearchPlan, deps: Deps): Promise<RunOutcome> {
  const headers = (token: string): Record<string, string> => ({
    apikey: planned.key,
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  });
  const first = planned.members[0];
  if (first === undefined) throw new RunRefused('no members');
  let campuses: { id: string; code: string }[];
  try {
    campuses = (await (
      await deps.fetcher(`${planned.api}/rest/v1/campuses?select=id,code`, {
        method: 'GET',
        headers: headers(first.token),
      })
    ).json()) as { id: string; code: string }[];
  } catch {
    throw new RunRefused('the campus list could not be read');
  }
  const campus = Array.isArray(campuses) ? campuses.find((c) => c.code === 'CFDSS') : undefined;
  if (campus === undefined) throw new RunRefused('the campus list has no CFDSS');
  const body = JSON.stringify({
    direction: 'to_campus',
    campus_id: campus.id,
    pin: { lat: 33.915, lng: 35.585 },
    local_date: planned.searchDate,
    local_time: '07:50',
  });
  // One search first: with no trip to find, a step would time an empty search. The last member asks, so that the
  // members of steps 1 and 2 are still searching for the first time.
  const probe = planned.members.at(-1) ?? first;
  let listed = 0;
  let refused: number | null = null;
  try {
    const response = await deps.fetcher(`${planned.api}/functions/v1/search-trips`, {
      method: 'POST',
      headers: headers(probe.token),
      body,
    });
    const parsed = (await response.json()) as { results?: unknown } | null;
    if (response.status === 200 && Array.isArray(parsed?.results)) listed = parsed.results.length;
    else refused = response.status;
  } catch {
    throw new RunRefused('the first search could not be read');
  }
  if (listed === 0) {
    const halted =
      refused === null
        ? 'the first search returned no trip: reset the demo data first'
        : `the first search was not a good answer (${String(refused)})`;
    deps.log(halted);
    return { steps: [], halted };
  }
  deps.log(`first search          ${String(listed)} trip(s) listed`);
  const steps: StepResult[] = [];
  let answered = 0;
  let wrongTotal = 0;
  for (const [index, n] of STEP_SIZES.entries()) {
    const label = LABELS[index] ?? `step ${String(index + 1)}`;
    // The windows are looked at before every step, not only at the start.
    const quiet = quietWindow(deps.now());
    if (quiet !== null) {
      const halted = `no run against staging now: ${quiet}`;
      deps.log(`${label.padEnd(20)} not started: ${halted}`);
      return { steps, halted };
    }
    const start = clockOf(deps.now());
    deps.log(`${label.padEnd(20)} starting ${start}`);
    const answers = await Promise.all(
      planned.members.slice(0, n).map(async (member) => {
        const t0 = performance.now();
        try {
          const response = await deps.fetcher(`${planned.api}/functions/v1/search-trips`, {
            method: 'POST',
            headers: headers(member.token),
            body,
          });
          let parsed: { mode?: string; code?: string; results?: unknown } | null;
          try {
            parsed = (await response.json()) as { mode?: string; code?: string; results?: unknown };
          } catch {
            parsed = null;
          }
          const good = response.status === 200 && parsed !== null && Array.isArray(parsed.results);
          return {
            ms: Math.round(performance.now() - t0),
            good,
            found: good && (parsed?.results as unknown[]).length > 0,
            key: keyOf(response.status, parsed),
          };
        } catch (error) {
          return {
            ms: Math.round(performance.now() - t0),
            good: false,
            found: false,
            key: `0:${error instanceof Error ? error.name : 'error'}`,
          };
        }
      }),
    );
    const end = clockOf(deps.now());
    const by: Record<string, number> = {};
    for (const a of answers) by[a.key] = (by[a.key] ?? 0) + 1;
    const wrong = answers.filter((a) => !a.good).length;
    answered += n;
    wrongTotal += wrong;
    const withRows = answers.filter((a) => a.found).length;
    // Christo's stop rule over the run so far (from 10 answers), and at once when a whole step failed.
    // And when a whole step found no trip: the demo data holds none for this day, so there is nothing to measure.
    const stopped =
      (answered >= 10 && wrongTotal / answered > 0.01) || wrong === n || withRows === 0;
    const result: StepResult = {
      label,
      n,
      start,
      end,
      ms: answers.map((a) => a.ms).sort((a, b) => a - b),
      by,
      withRows,
      stopped,
    };
    steps.push(result);
    deps.log(formatStep(result));
    if (stopped || index === STEP_SIZES.length - 1) break;
    await deps.sleep(index < 2 ? planned.idleSeconds : REPEAT_GAP_SECONDS);
  }
  return { steps, halted: null };
}

export function formatStep(s: StepResult): string {
  const mid = s.ms[Math.floor(s.n / 2)] ?? 0;
  // A step with no good answer at all stopped for that, not for the trips.
  const empty =
    s.withRows === 0 &&
    Object.keys(s.by).every((key) => /^200:(refined|estimates_only)$/.test(key));
  const why = empty
    ? ' STOPPED: no search of this step returned a trip (reset the demo data first)'
    : ' STOPPED: more than 1 % of the run was not a good answer';
  return (
    `${s.label.padEnd(20)} start ${s.start} end ${s.end} n=${String(s.n)} min ${String(s.ms[0])} median ${String(mid)} ` +
    `max ${String(s.ms[s.n - 1])} with trips ${String(s.withRows)}/${String(s.n)} ${JSON.stringify(s.by)}${s.stopped ? why : ''}\n` +
    `  all ms: ${s.ms.join(' ')}`
  );
}

/** The one way a request leaves: no redirect followed, every request bounded. */
export function realFetcher(): Fetcher {
  return (url, init) =>
    fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

export interface CliDeps extends Omit<Deps, 'log'> {
  readFile?: (path: string) => string;
  /** Deletes the token file when the run is over. */
  remove: (path: string) => void;
  /** Whether a path is a symbolic link (deleting a link would keep the tokens). */
  isLink: (path: string) => boolean;
  out: (text: string) => void;
  err: (text: string) => void;
  /** Ends the process after a stop signal; the real one is process.exit. */
  exit?: (code: number) => void;
}

const DELETE_FAILED =
  'search-steps: the token file could not be deleted: delete the token file by hand now';

/** The signals that would end the process before the token file is deleted (SIGKILL cannot be caught). */
const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT'] as const;

export function realCliDeps(): CliDeps {
  return {
    fetcher: realFetcher(),
    now: () => new Date(),
    sleep: (s) => new Promise((resolve) => setTimeout(resolve, s * 1000)),
    remove: (path) => {
      rmSync(path, { force: true });
    },
    isLink: (path) => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true,
    out: (t) => process.stdout.write(`${t}\n`),
    err: (t) => process.stderr.write(`${t}\n`),
  };
}

/** The line a counted answer goes under: the status and a short plain word of ours or the server's, never a text it chose. */
function keyOf(
  status: number,
  parsed: { mode?: unknown; code?: unknown; results?: unknown } | null,
): string {
  if (parsed === null) return `${String(status)}:unreadable`;
  const word = parsed.mode ?? parsed.code;
  if (typeof word === 'string' && /^[A-Za-z0-9_]{1,24}$/.test(word)) {
    return Array.isArray(parsed.results) || status !== 200
      ? `${String(status)}:${word}`
      : `${String(status)}:no_results`;
  }
  if (word !== undefined) return `${String(status)}:other`;
  return status === 200 && !Array.isArray(parsed.results) ? '200:no_results' : String(status);
}

/** What a person sees and the exit code. Only this tool's own refusals print their text; anything else prints a fixed line. */
export async function cli(
  argv: readonly string[],
  env: Record<string, string | undefined>,
  deps: CliDeps,
): Promise<number> {
  let tokens: string | null = null;
  let code = 1;
  let held: (() => void) | null = null;
  let onExit: (() => void) | null = null;
  try {
    const planned = planSearchSteps(parseSearchArgs(argv), env, deps.now(), deps.readFile);
    if (deps.isLink(planned.tokens))
      throw new RunRefused(
        'the token file must not be a symbolic link (deleting it would keep the tokens)',
      );
    // From here the token file is this tool's to delete, whatever happens. A stop signal ends the tool at once, so
    // it deletes the file first (the run awaits requests, so the handler runs); and anything that ends the process
    // another way, such as a closed output pipe raising an unhandled error, runs the `exit` hook below.
    tokens = planned.tokens;
    const exit = deps.exit ?? ((status: number) => process.exit(status));
    held = (): void => {
      try {
        deps.remove(planned.tokens);
      } catch {
        deps.err(DELETE_FAILED);
      }
      exit(1);
    };
    onExit = (): void => {
      try {
        deps.remove(planned.tokens);
      } catch {
        // The process is ending, but stderr may still work: say so (a closed stdout alone is the usual cause).
        try {
          deps.err(DELETE_FAILED);
        } catch {
          // nothing more can be said
        }
      }
    };
    for (const signal of STOP_SIGNALS) process.on(signal, held);
    process.once('exit', onExit);
    const outcome = await runSearchSteps(planned, {
      ...deps,
      log: (t) => {
        deps.out(t);
      },
    });
    code = outcome.halted !== null || outcome.steps.some((s) => s.stopped) ? 1 : 0;
  } catch (error) {
    // Deleted below before anything else can go wrong: a failing print must not skip it.
    try {
      deps.err(
        error instanceof RunRefused
          ? `search-steps: ${error.message}`
          : `search-steps: failed (${error instanceof Error ? error.name : 'error'})`,
      );
    } catch {
      // the output is gone; the exit code says it
    }
  }
  if (tokens !== null) {
    try {
      deps.remove(tokens);
    } catch {
      try {
        deps.err(DELETE_FAILED);
      } catch {
        // the output is gone
      }
      code = 1;
    }
  }
  // The handlers stay until the file is gone: a stop signal during the delete above still ends in the file deleted.
  if (held !== null) for (const signal of STOP_SIGNALS) process.off(signal, held);
  if (onExit !== null) process.off('exit', onExit);
  return code;
}

if (import.meta.main)
  process.exitCode = await cli(process.argv.slice(2), process.env, realCliDeps());
