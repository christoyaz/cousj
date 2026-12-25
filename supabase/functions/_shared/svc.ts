// The svc RPCs the push functions call through PostgREST (design 01 §4 row 18; 03 §1.1, §3.20; B13a's
// functions): the `svc` schema, exposed, with USAGE for service_role only (02 DM-4), reached with the
// server's secret key. Plain fetch, no client library. A failed call throws SvcError with the HTTP status
// only: never the response body, which could echo a token.
import { projectFetch } from './project-fetch.ts';

export interface ClaimedToken {
  id: string;
  token: string;
}

/**
 * One row of svc.outbox_claim (B13a): never the inbox ctx, only the generic key and the ids. B34 adds the trip's
 * departure instant and the recipient's side of it, for an event about a trip (null for any other).
 */
export interface ClaimedRow {
  id: number;
  attempt: number;
  notification_id: string;
  type: string;
  generic_key: string;
  priority: string;
  collapse_key: string | null;
  deep_link: string | null;
  trip_at?: string | null;
  role?: 'driver' | 'passenger' | null;
  tokens: ClaimedToken[];
}

/** One result for svc.outbox_mark, tied to the claim's attempt (B13a round 1). */
export interface MarkResult {
  id: number;
  attempt: number;
  ok: boolean;
  retry?: boolean;
  error?: string;
  tickets?: { id: string; token_id: string }[];
}

export interface DueReceipt {
  ticket_id: string;
  token: string;
}

export interface Svc {
  claim(batch: number): Promise<ClaimedRow[]>;
  mark(results: MarkResult[]): Promise<{ marked: number; skipped: number }>;
  prune(token: string): Promise<boolean>;
  receiptsDue(): Promise<DueReceipt[]>;
}

export class SvcError extends Error {
  readonly status: number;
  constructor(rpc: string, status: number) {
    super(`svc.${rpc}: HTTP ${String(status)}`);
    this.name = 'SvcError';
    this.status = status;
  }
}

export interface SvcOptions {
  url: string;
  key: string;
  fetch?: typeof fetch;
}

/** One svc RPC through PostgREST (svcClient's, and ops-health's svc.ops_health). */
export function svcRpc(
  options: SvcOptions,
): <T>(name: string, args: Record<string, unknown>) => Promise<T> {
  const fetcher = projectFetch(options.url, options.fetch);
  const base = `${options.url.replace(/\/+$/, '')}/rest/v1/rpc`;
  const headers: Record<string, string> = {
    apikey: options.key,
    'content-type': 'application/json',
    'content-profile': 'svc',
    'accept-profile': 'svc',
    ...(options.key.split('.').length === 3 ? { authorization: `Bearer ${options.key}` } : {}),
  };
  async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const response = await fetcher(`${base}/${name}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new SvcError(name, response.status);
    }
    return (await response.json()) as T;
  }
  return rpc;
}

/** The PostgREST client of the svc schema. A legacy service-role JWT also goes as the bearer token. */
export function svcClient(options: SvcOptions): Svc {
  const rpc = svcRpc(options);
  return {
    claim: (batch) => rpc<ClaimedRow[]>('outbox_claim', { p_batch: batch }),
    mark: (results) =>
      rpc<{ marked: number; skipped: number }>('outbox_mark', {
        p_results: results,
      }),
    prune: (token) => rpc<boolean>('prune_push_token', { p_token: token }),
    receiptsDue: () => rpc<DueReceipt[]>('push_receipts_due', {}),
  };
}
