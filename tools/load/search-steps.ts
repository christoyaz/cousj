// B101: the stepped first-search run on our staging host (Christo, 24 Dec 2026): 5 members search at once, then 10,
// then 20, then the same 20 again, with a quiet spell between the first steps, so the cost of a first search and what
// bends under a burst can be read from one run. `COUSJ_STEPS_GO=yes COUSJ_LOAD_APIKEY=<public key> node
// tools/load/search-steps.ts --api https://api.cousj-staging.duckdns.org --tokens <file> [--idle 30..300]`.
// This part is the plan and the arguments; the run itself, its output and the deleting of the token file come in the next part.
// It refuses everything but our staging API (compared whole), a quiet hour (the runner's backup and nightly windows),
// a token file inside the repository, fewer than 20 members and any member who is not an invented demo persona
// (staff personas never are). One search per member per step, to the search-trips function as the app does; no
// redirect is followed; the run stops when, over the whole run so far (from 10 answers), more than 1 % were not a good 200 with a results list, or when a whole step failed. It prints times
// and counts only, never a token, a key or a member's name. Whoever starts it reads the deploy workflow first and has
// told Christo the start time (docs/runbooks/load-test.md).
import { readFileSync } from 'node:fs';
import { assertOutsideRepository } from './paths.ts';
import { beirutTomorrow, quietWindow } from './run.ts';
import { STAGING_API, personaNames } from './tokens.ts';

/** A refusal this tool raises itself: its text is fixed and safe to print (nothing from a file, a header or a server). */
export class RunRefused extends Error {}

/** Members searching at once in each step; the last step repeats the 20 for the warm reading. */
export const STEP_SIZES = [5, 10, 20, 20] as const;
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
    key,
    members,
    searchDate: beirutTomorrow(now),
    idleSeconds: options.idle,
  };
}
