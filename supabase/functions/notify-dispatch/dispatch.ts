// notify-dispatch's work (design 03 §3.20 steps 3-4, 01 §10.1; B13b): claim due outbox rows through
// svc.outbox_claim (at most 100), send one generic message per token to the PushProvider in requests of at
// most 100 messages and at most 6 at once, then record each row's outcome with svc.outbox_mark under the
// claim's attempt, and prune the tokens Expo calls DeviceNotRegistered. Repeats until a claim comes back
// empty or MAX_ROUNDS is reached (the one-minute sweep wakes it again). Nothing about a message (a token, a
// text) is logged or returned: only counts.
//
// Round 1, /code-review high (B13b): each row is marked on its own call, retried (a mark is safe to repeat:
// the attempt guard), so one failed call or one refused row never leaves the rest of the claim sending for
// the sweep to push again; its tickets keep only what outbox_mark takes (an id of its form, at most 100); the
// dead tokens are pruned even when a mark fails; the counts are those of the marks that applied. A request
// Expo refuses as a whole with a 4xx (not 401 or 403, which every part would get) is split in halves and
// sent again, so only the message it refuses is dead, not the other members' sharing its request.
//
// Round 2, an independent Claude reviewer and /security-review (B13b): only a 400 or a 413 is split (a 404,
// 405 or 408 is about the request, not a message, so splitting it would cost 2n-1 requests for nothing); a
// token whose message is refused alone while Expo took another message of the same request is pruned, so the
// split is paid once, not on every later push to that member (a refusal of every request prunes nothing); a
// retried mark that finds its row already moved counts by its own outcome (its earlier try most likely
// applied, its answer lost); and each dead token's prune is tried on its own, the round keeping its first
// failure.
//
// Cross-check of the round 2 fixes (B13b): a lone refused message is sent alone once more after Expo took
// another of its request, and its token is pruned only if that resend is refused too, so a request-level 400
// that clears partway through the split (a proxy or gateway glitch) prunes no valid token.
//
// A row's outcome (decisions log, B13b): sent when at least one of its tokens got an ok ticket (with those
// tickets), so a retry never pushes twice to a device that already has it; otherwise failed with a retry
// when any token's failure was retryable (network, 429, 5xx, MessageRateExceeded), else dead. A row whose
// generic key has no catalogue text is dead (`unknown_key`) and sends nothing.
import {
  DEAD_TOKEN,
  MAX_SEND,
  PushSendError,
  RETRYABLE_TICKET_ERRORS,
  errorCode,
  type PushMessage,
  type PushProvider,
} from '../../../packages/push/src/index.ts';
import { pushChannel, pushContent, type PushContent } from '../_shared/push-text.ts';
import type { ClaimedRow, MarkResult, Svc } from '../_shared/svc.ts';

export const CLAIM_BATCH = 100;
/** 01 §10.1: at most 6 parallel connections to Expo. */
export const MAX_PARALLEL = 6;
export const MAX_ROUNDS = 10;
/** The waits before a mark's second and third try (ms). */
export const MARK_RETRY_MS = [200, 800] as const;
/** svc.outbox_mark's rules for a ticket (B13a): this id form, at most 100 a row. */
const TICKET_ID = /^[A-Za-z0-9_-]{1,100}$/;
const MAX_TICKETS = 100;

export interface DispatchSummary {
  claimed: number;
  sent: number;
  failed: number;
  dead: number;
  pruned: number;
  skipped: number;
}

type Outcome =
  { ok: true; ticket: string } | { ok: false; error: string; retry: boolean; refusedAlone?: true };

interface Outgoing {
  row: ClaimedRow;
  tokenId: string;
  message: PushMessage;
}

function messageFor(row: ClaimedRow, token: string, content: PushContent): PushMessage {
  const data: Record<string, string> = { type: row.type, id: row.notification_id };
  if (row.deep_link !== null) data['url'] = row.deep_link;
  const message: PushMessage = {
    to: token,
    title: content.title,
    body: content.body,
    data,
    priority: row.priority === 'high' ? 'high' : 'normal',
  };
  // B34: Android files the push in the app's channel for its kind (05 §10.2 step 1).
  const channelId = pushChannel(row.generic_key);
  if (channelId !== undefined) message.channelId = channelId;
  return message;
}

/** Runs `tasks` with at most `limit` running at once. */
async function inParallel(tasks: (() => Promise<void>)[], limit: number): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      const task = tasks[next];
      next += 1;
      if (task !== undefined) await task();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
}

/**
 * Only a refusal that one message can cause is split: a 400 (a token Expo refuses, a mix of projects) or a 413.
 * Any other (401 or 403 for the access token, 404 or 405 for the address, 408) is the same for every part.
 */
const SPLITTABLE = new Set(['http_400', 'http_413']);
const splittable = (failure: PushSendError): boolean =>
  !failure.retryable && SPLITTABLE.has(failure.code);

/** Expo took the request that carried this message: its outcome is a ticket. */
const taken = (outcome: Outcome | undefined): boolean =>
  outcome !== undefined && (outcome.ok || outcome.error.startsWith('ticket:'));

async function sendChunk(
  provider: PushProvider,
  chunk: Outgoing[],
  start: number,
  outcomes: Outcome[],
): Promise<void> {
  try {
    const tickets = await provider.send(chunk.map((entry) => entry.message));
    tickets.forEach((ticket, index) => {
      if (ticket.status === 'ok') {
        outcomes[start + index] = { ok: true, ticket: ticket.id };
      } else {
        const code = errorCode(ticket);
        outcomes[start + index] = {
          ok: false,
          error: `ticket:${code}`,
          retry: RETRYABLE_TICKET_ERRORS.has(code),
        };
      }
    });
  } catch (error) {
    const failure =
      error instanceof PushSendError ? error : new PushSendError('provider_error', true);
    if (chunk.length > 1 && splittable(failure)) {
      // Expo took none of it: send each half again, until the refused message is alone.
      const half = Math.ceil(chunk.length / 2);
      await sendChunk(provider, chunk.slice(0, half), start, outcomes);
      await sendChunk(provider, chunk.slice(half), start + half, outcomes);
      return;
    }
    chunk.forEach((_entry, index) => {
      outcomes[start + index] = { ok: false, error: failure.code, retry: failure.retryable };
    });
    if (chunk.length === 1 && splittable(failure)) {
      outcomes[start] = { ok: false, error: failure.code, retry: false, refusedAlone: true };
    }
  }
}

async function sendAll(provider: PushProvider, outgoing: Outgoing[]): Promise<Outcome[]> {
  const outcomes: Outcome[] = new Array<Outcome>(outgoing.length);
  const tasks: (() => Promise<void>)[] = [];
  for (let start = 0; start < outgoing.length; start += MAX_SEND) {
    const chunk = outgoing.slice(start, start + MAX_SEND);
    tasks.push(async () => {
      await sendChunk(provider, chunk, start, outcomes);
      // A message refused alone is that token's own refusal only if Expo took another of the request and,
      // sent alone once more after that, refuses it again: a request-level 400 that cleared mid-split
      // takes it then (cross-check of the round 2 fixes).
      const range = outcomes.slice(start, start + chunk.length);
      if (range.some(taken)) {
        for (const [index, outcome] of range.entries()) {
          if (outcome !== undefined && !outcome.ok && outcome.refusedAlone === true)
            await sendChunk(provider, chunk.slice(index, index + 1), start + index, outcomes);
        }
      } else {
        range.forEach((outcome, index) => {
          if (outcome !== undefined && !outcome.ok && outcome.refusedAlone === true) {
            outcomes[start + index] = { ok: false, error: outcome.error, retry: false };
          }
        });
      }
    });
  }
  await inParallel(tasks, MAX_PARALLEL);
  return outcomes;
}

function resultFor(row: ClaimedRow, outcomes: { tokenId: string; outcome: Outcome }[]): MarkResult {
  if (outcomes.some(({ outcome }) => outcome.ok)) {
    // Only the tickets outbox_mark takes; one it would refuse is left unread by push-receipts.
    const tickets = outcomes
      .flatMap(({ tokenId, outcome }) =>
        outcome.ok && TICKET_ID.test(outcome.ticket)
          ? [{ id: outcome.ticket, token_id: tokenId }]
          : [],
      )
      .slice(0, MAX_TICKETS);
    return { id: row.id, attempt: row.attempt, ok: true, tickets };
  }
  const failures = outcomes.flatMap(({ outcome }) => (outcome.ok ? [] : [outcome]));
  const retryable = failures.find((failure) => failure.retry);
  const first = retryable ?? failures[0];
  return {
    id: row.id,
    attempt: row.attempt,
    ok: false,
    retry: retryable !== undefined,
    error: first?.error ?? 'no_token',
  };
}

/**
 * Marks one row, tried up to three times; true when the mark applied. A retry that finds the row already
 * moved counts as applied: its earlier try most likely did, with its answer lost (a stale claim whose answer
 * was also lost would be counted too, a count only).
 */
async function markOne(svc: Svc, mark: MarkResult): Promise<boolean> {
  for (let index = 0; ; index += 1) {
    try {
      const { marked } = await svc.mark([mark]);
      return marked > 0 || index > 0;
    } catch (error) {
      const wait = MARK_RETRY_MS[index];
      if (wait === undefined) throw error;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

/** One claim, its sends and its marks. */
async function round(svc: Svc, provider: PushProvider, summary: DispatchSummary): Promise<number> {
  const rows = await svc.claim(CLAIM_BATCH);
  summary.claimed += rows.length;
  if (rows.length === 0) return 0;
  const outgoing: Outgoing[] = [];
  const results = new Map<number, MarkResult>();
  for (const row of rows) {
    const content = pushContent(row.generic_key, { tripAt: row.trip_at, role: row.role });
    if (content === undefined) {
      results.set(row.id, {
        id: row.id,
        attempt: row.attempt,
        ok: false,
        retry: false,
        error: 'unknown_key',
      });
      continue;
    }
    for (const token of row.tokens)
      outgoing.push({ row, tokenId: token.id, message: messageFor(row, token.token, content) });
  }
  const outcomes = await sendAll(provider, outgoing);
  const dead = new Set<string>();
  const byRow = new Map<number, { tokenId: string; outcome: Outcome }[]>();
  outgoing.forEach((entry, index) => {
    const outcome = outcomes[index] ?? { ok: false, error: 'provider_error', retry: true };
    if (!outcome.ok && (outcome.error === `ticket:${DEAD_TOKEN}` || outcome.refusedAlone === true))
      dead.add(entry.message.to);
    const list = byRow.get(entry.row.id) ?? [];
    list.push({ tokenId: entry.tokenId, outcome });
    byRow.set(entry.row.id, list);
  });
  for (const row of rows) {
    if (!results.has(row.id)) results.set(row.id, resultFor(row, byRow.get(row.id) ?? []));
  }
  let failure: unknown;
  try {
    const tasks = [...results.values()].map((mark) => async () => {
      try {
        if (!(await markOne(svc, mark))) summary.skipped += 1;
        else if (mark.ok) summary.sent += 1;
        else if (mark.retry === true) summary.failed += 1;
        else summary.dead += 1;
      } catch (error) {
        failure ??= error;
      }
    });
    await inParallel(tasks, MAX_PARALLEL);
  } finally {
    for (const token of dead) {
      try {
        if (await svc.prune(token)) summary.pruned += 1;
      } catch (error) {
        failure ??= error;
      }
    }
  }
  if (failure !== undefined) throw failure;
  return rows.length;
}

export async function dispatch(
  svc: Svc,
  provider: PushProvider,
  maxRounds = MAX_ROUNDS,
): Promise<DispatchSummary> {
  const summary: DispatchSummary = {
    claimed: 0,
    sent: 0,
    failed: 0,
    dead: 0,
    pruned: 0,
    skipped: 0,
  };
  for (let index = 0; index < maxRounds; index += 1) {
    if ((await round(svc, provider, summary)) === 0) break;
  }
  return summary;
}
