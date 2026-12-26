// PT-RATE-05 (design 08 §14.3; 01 §7.2, AC-ARCH-17), the edge limit: from an untrusted source, requests that each
// claim another address in X-Forwarded-For and Sb-Forwarded-For still share one bucket and stop at the cap. It
// sends a few more requests than the Auth cap to the Auth health path with no key, so it blocks only the caller's own
// address on Auth, for a minute. Not covered here: the address in Auth's audit row (read on the host) and
// Auth's own per-IP limits. Run it from outside the host, and only when a staging run is allowed.
// It needs a machine with ONE outgoing address, so not a cloud session: requests leaving through several addresses
// share the count between buckets, none reaches the cap, and a working limiter looks like a broken one.
// Wait a minute before running realtime-outsider.ts from the same address.
// Usage: node tools/staging/rate-spoof.ts https://api.cousj-staging.duckdns.org
import { read } from '../checks/lib/repo.ts';
import { targetOf } from './target.ts';

const EXTRA = 10;
const MAX_LIMIT = 600;
const TIMEOUT_MS = 10_000;
/** The edge counts over one sliding minute (Caddyfile): a slower run proves nothing. */
const WINDOW_MS = 60_000;

export interface SpoofResult {
  ok: boolean;
  sent: number;
  /** 1-based; 0 when nothing was refused. */
  firstRefused: number;
  reason: string;
  /** Worth reading beside a pass. */
  note: string;
  /** How many answers came back with each status code. */
  statuses: Record<string, number>;
}

/**
 * An address from 240.0.0.0/4 (reserved, nobody's), different in each of its first two octets from one request
 * to the next, so that a limiter keyed on any prefix of what the client wrote would give each its own bucket.
 */
function claimed(index: number, third: number): string {
  return `${String(240 + (index % 15))}.${String(index % 251)}.${String(third)}.1`;
}

function checkLimit(limit: number): number {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new Error(`the limit must be a whole number from 1 to ${String(MAX_LIMIT)}`);
  }
  return limit;
}

/** EDGE_RATE_AUTH_PER_MIN as an env file sets it. */
export function authLimitOf(envText: string): number {
  return checkLimit(Number(/^EDGE_RATE_AUTH_PER_MIN=(\d+)$/m.exec(envText)?.[1]));
}

export async function spoofedRun(options: {
  api: string;
  limit: number;
  now?: () => number;
}): Promise<SpoofResult> {
  const now = options.now ?? (() => performance.now());
  const { api } = targetOf(options.api);
  const limit = checkLimit(options.limit);
  const sent = limit + EXTRA;
  let firstRefused = 0;
  let throughAfter = 0;
  const statuses: Record<string, number> = {};
  const started = now();
  for (let index = 1; index <= sent; index += 1) {
    const response = await fetch(`${api}/auth/v1/health`, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'x-forwarded-for': claimed(index, 1),
        'sb-forwarded-for': claimed(index, 2),
      },
    });
    await response.body?.cancel();
    statuses[response.status] = (statuses[response.status] ?? 0) + 1;
    if (response.status === 429) firstRefused ||= index;
    else if (firstRefused !== 0) throughAfter += 1;
  }
  const slow = now() - started > WINDOW_MS;
  const fault =
    firstRefused === 0
      ? "never refused: each claimed address got its own bucket, or no limit is on, or the caller left through more than one address (read the host's log)"
      : firstRefused === 1
        ? 'the first request was already refused: wait a minute and run again'
        : firstRefused > limit + 1
          ? 'refused only after the cap'
          : throughAfter > 0
            ? 'a request got through after the first refusal'
            : '';
  // A run longer than the window fails a working limiter too: say that, not that the limiter is broken.
  const reason = fault !== '' && slow ? 'too slow to prove anything: over a minute' : fault;
  const note =
    reason === '' && firstRefused <= limit
      ? 'refused before the cap: other traffic from this address, or a lower cap on the host'
      : '';
  return { ok: reason === '', sent, firstRefused, reason, note, statuses };
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const limit = authLimitOf(read('infra/compose/staging.plain.env'));
  const result = await spoofedRun({ api: process.argv[2] ?? '', limit });
  console.log(
    `PT-RATE-05 ${result.ok ? 'PASS' : 'FAIL'}: ${String(result.sent)} requests, cap ${String(limit)}, first refused ${String(result.firstRefused)}, answers by status ${JSON.stringify(result.statuses)}. ${result.reason}${result.note}`,
  );
  process.exitCode = result.ok ? 0 : 1;
}
