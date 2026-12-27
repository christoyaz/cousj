// fuel-price-fetch (design 04 §7.7.1 with S0-139; 01 §4 rows 8 and 16, §11; 08 PR-3, PR-8, §15.5; B69): POST only, the
// signed wake header checked before anything else, then one GET of the one page, through safeFetch: https, that host
// only, no redirect, 5 s, 2 MB, text/html. The table read from it goes to svc.ingest_fuel_price, which decides. The page
// is stored first (fuel-snapshots, `ipt/<the table's date>/<sha256>.html`, so a price row names its own page), and
// removed again when this run stored it, the database had nothing to write and no price or refusal cites it (another
// run may have read the same copy meanwhile). A copy an earlier run stored is never removed: a price may stand on it. Whatever goes wrong is told to svc.fuel_fetch_failed as a code; the last price
// stays. After the run, whatever became of it, the pages over 13 months old are removed (./prune.ts). The answer and
// the log lines hold codes and counts only, never the page, a figure or an error's text.
import { SafeFetchError, safeFetch } from '../../../packages/net/src/index.ts';
import { verifyInternal } from '../_shared/internal-auth.ts';
import { projectFetch } from '../_shared/project-fetch.ts';
import { svcRpc } from '../_shared/svc.ts';
import { parseFuelPage } from '../_shared/fuel-page.ts';
import { prune } from './prune.ts';
import { restSnapshots, type Snapshots } from './snapshots.ts';

export const NAME = 'fuel-price-fetch';
const ORIGIN = 'https://www.iptgroup.com.lb';
/** The only origins safeFetch may ask (08 PR-8). */
export const ALLOWED_ORIGINS = [ORIGIN];
export const PAGE_URL = `${ORIGIN}/ipt/en/our-stations/fuel-prices`;
/** 08 PR-8's size cap: the bucket's own limit (01 §11), so a page that is read can be stored. */
export const MAX_PAGE_BYTES = 2_097_152;
/** 04 asks for a contact address here too: the student's to give, so none is sent yet (docs/notes/b69-fuel-job.md). */
const USER_AGENT = 'CoUSJ-fuel-bot/1.0';

export interface FuelConfig {
  secret: string | undefined;
  supabaseUrl: string | undefined;
  serverKey: string | undefined;
}

export interface FuelOptions {
  config: FuelConfig;
  now?: () => number;
  fetch?: typeof fetch;
  log?: (line: string) => void;
  /** The page's time limit, shorter in a test. */
  timeoutMs?: number;
  /** The same for one call to the storage. */
  storageTimeoutMs?: number;
}

export interface FuelSummary {
  outcome: 'approved' | 'unchanged' | 'rejected' | 'held';
  check?: string;
  /** `left`: it should have been removed and could not be. */
  snapshot: 'kept' | 'removed' | 'left';
}

type Rpc = ReturnType<typeof svcRpc>;

/** A run that gave no table, by its code (^[a-z_]+$, svc.fuel_fetch_failed's rule). */
class RunFailure extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const present = (value: string | undefined): value is string => value !== undefined && value !== '';

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const isAnswer = (
  value: unknown,
): value is { outcome: FuelSummary['outcome']; new: boolean; cited: boolean; check?: unknown } => {
  if (typeof value !== 'object' || value === null) return false;
  const answer = value as { outcome?: unknown; new?: unknown; cited?: unknown };
  return (
    ['approved', 'unchanged', 'rejected', 'held'].includes(String(answer.outcome)) &&
    typeof answer.new === 'boolean' &&
    typeof answer.cited === 'boolean'
  );
};

async function readPage(options: FuelOptions) {
  try {
    const page = await safeFetch(PAGE_URL, {
      allow: ALLOWED_ORIGINS,
      accept: 'text/html',
      headers: { accept: 'text/html', 'user-agent': USER_AGENT },
      maxBytes: MAX_PAGE_BYTES,
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
      ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
    });
    if (page.status !== 200) throw new RunFailure('http_status');
    return page;
  } catch (error) {
    throw error instanceof SafeFetchError ? new RunFailure(error.reason) : error;
  }
}

async function run(options: FuelOptions, rpc: Rpc, snapshots: Snapshots): Promise<FuelSummary> {
  const page = await readPage(options);
  const table = parseFuelPage(page.text());
  if (table === null) throw new RunFailure('page_changed');
  const hash = await sha256(page.body);
  const path = `ipt/${table.effectiveOn}/${hash}.html`;
  let stored: boolean;
  try {
    stored = await snapshots.store(path, page.body);
  } catch {
    throw new RunFailure('snapshot_failed');
  }
  const answer = await rpc<unknown>('ingest_fuel_price', {
    p_effective_on: table.effectiveOn,
    p_ron95: table.ron95,
    p_ron98: table.ron98,
    p_diesel: table.diesel,
    p_raw_sha256: hash,
  }).catch(() => null);
  // The page stays: the call may have been carried out though its answer was lost.
  if (!isAnswer(answer)) throw new RunFailure('ingest_failed');
  let snapshot: FuelSummary['snapshot'] = 'kept';
  if (stored && !answer.new && !answer.cited)
    snapshot = (await snapshots.remove(path)) ? 'removed' : 'left';
  return {
    outcome: answer.outcome,
    ...(typeof answer.check === 'string' ? { check: answer.check } : {}),
    snapshot,
  };
}

export function fuelPriceHandler(options: FuelOptions): (request: Request) => Promise<Response> {
  const now = options.now ?? Date.now;
  const write = options.log ?? ((line: string) => console.log(line));
  const log = (entry: object): void => write(JSON.stringify({ fn: NAME, ...entry }));
  return async (request) => {
    await request.body?.cancel();
    if (request.method !== 'POST') return reply(405, { code: 'invalid_input' });
    const { secret, supabaseUrl, serverKey } = options.config;
    const auth = await verifyInternal(request.headers.get('x-internal-auth'), NAME, secret, now());
    if (auth !== 'ok' && auth !== 'no_secret') {
      log({ refused: auth });
      return reply(403, { code: 'forbidden' });
    }
    if (auth === 'no_secret' || !present(supabaseUrl) || !present(serverKey)) {
      log({ error: 'not_configured' });
      return reply(500, {});
    }
    // The project's own API, database and storage alike, through the one adapter that may (08 §15.5).
    const server = {
      url: supabaseUrl,
      key: serverKey,
      fetch: projectFetch(supabaseUrl, options.fetch),
    };
    const rpc = svcRpc(server);
    const snapshots = restSnapshots({
      ...server,
      ...(options.storageTimeoutMs === undefined ? {} : { timeoutMs: options.storageTimeoutMs }),
    });
    const answer = async (): Promise<Response> => {
      try {
        const summary = await run(options, rpc, snapshots);
        log(summary);
        return reply(200, summary);
      } catch (error) {
        const code = error instanceof RunFailure ? error.code : 'internal';
        try {
          await rpc<boolean>('fuel_fetch_failed', { p_code: code });
        } catch {
          log({ error: 'internal', code });
          return reply(502, {});
        }
        log({ outcome: 'failed', code });
        return reply(200, { outcome: 'failed', code });
      }
    };
    const response = await answer();
    try {
      const { removed, failed } = await prune(snapshots, now());
      if (removed + failed > 0) log({ pruned: removed, left: failed });
    } catch {
      log({ error: 'prune_failed' });
    }
    return response;
  };
}
