// The messages still waiting for the network when the member leaves their chat (05 §9.1, D8: retried with the same
// client_msg_id while the app is alive). The screen hands them over when it goes and takes them back when it
// opens again; meanwhile flushWaiting() sends them. Forgotten at sign-out and when another account signs in: a
// screen made before that (an older `epoch`) can no longer hand anything over. Those of a trip with an offline card
// are also on disk (send-store.ts, B96) and restoreSends() takes them back at the next launch.
import { listMessages, sendMessage, type QuickReplyCode, type RpcResult } from '@cousj/api-client';
import { randomUUID } from 'expo-crypto';
import { useEffect } from 'react';
import { getSupabase } from '../../lib/supabase';
import { currentOwner } from '../offline-card/owner';
import { dropSend, failSend, putSend, readSends } from '../offline-card/send-store';
import type { PendingSend } from './conversation-queries';

/** How often the waiting messages of chats that are not open are tried. */
export const WAITING_FLUSH_MS = 10_000;
const CALL_TIMEOUT_MS = 10_000;

const held = new Map<string, readonly PendingSend[]>();
let epoch = 0;
let owner: string | undefined;
let watching = false;
let flushing: Promise<void> | null = null;

export const waitingEpoch = (): number => epoch;

export function clearWaitingSends(): void {
  epoch += 1;
  held.clear();
}

/** Listens for sign-out and account change, once. */
export function watchAccount(): void {
  if (watching) return;
  const auth = getSupabase().auth as ReturnType<typeof getSupabase>['auth'] | undefined;
  if (auth === undefined) return;
  watching = true;
  auth.onAuthStateChange((event, session) => {
    const id = session?.user.id;
    if (event === 'SIGNED_OUT' || (id !== undefined && owner !== undefined && id !== owner)) {
      clearWaitingSends();
      owner = undefined;
    }
    if (id !== undefined) owner = id;
  });
}

/** What a screen that goes still had unsent. */
export function keepWaiting(
  conversationId: string,
  sends: readonly PendingSend[],
  since: number,
): void {
  if (since !== epoch || sends.length === 0) return;
  // Two screens of one chat can each leave some behind: both are kept, in the order written.
  const byId = new Map(
    [...(held.get(conversationId) ?? []), ...sends].map((p) => [p.clientMsgId, p]),
  );
  held.set(
    conversationId,
    [...byId.values()].sort((a, b) => a.at.localeCompare(b.at)),
  );
}

/** Gives a chat's messages back to the screen that opens it. */
export function takeWaiting(conversationId: string): readonly PendingSend[] {
  const sends = held.get(conversationId) ?? [];
  held.delete(conversationId);
  return sends;
}

async function timed<T>(call: (signal: AbortSignal) => Promise<RpcResult<T>>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CALL_TIMEOUT_MS);
  try {
    return await call(controller.signal);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const unanswered = (code: string) => code === 'network' || code === 'timeout';
function failAll(sends: readonly PendingSend[]) {
  for (const p of sends) void failSend(p.clientMsgId);
  return sends.map((p) => ({ ...p, failed: true }));
}

/** A message the server has, out of what is held. */
function forget(id: string, clientMsgId: string): void {
  const left = held.get(id)?.filter((p) => p.clientMsgId !== clientMsgId);
  if (left === undefined) return;
  if (left.length === 0) held.delete(id);
  else held.set(id, left);
}

/** One chat's messages, in the order written; stops as soon as a screen or a sign-out took them. */
async function flushOne(id: string): Promise<void> {
  let sends = held.get(id);
  if (sends === undefined || sends.every((p) => p.failed)) return;
  // Closed by time, a block or a moderator since: nothing is sent into it (the server refuses it too).
  const read = await timed((signal) => listMessages(getSupabase(), id, { limit: 1 }, signal));
  if (held.get(id) !== sends || read === null) return;
  if (read.error !== null) {
    // Only a chat that is not there is final; a server fault or a rate limit is tried again.
    if (read.error.code === 'not_found') held.set(id, failAll(sends));
    return;
  }
  if (read.data.conversation.state !== 'open') {
    held.set(id, failAll(sends));
    return;
  }
  for (const next of sends.filter((p) => !p.failed)) {
    const result = await timed((signal) =>
      sendMessage(getSupabase(), id, next.content, next.clientMsgId, signal),
    );
    if (result?.error === null) void dropSend(next.clientMsgId);
    // Another message joined while this one went: the sent one leaves what is held now.
    if (held.get(id) !== sends) {
      if (result?.error === null) forget(id, next.clientMsgId);
      return;
    }
    if (result === null) return;
    if (result.error !== null && unanswered(result.error.code)) return;
    if (result.error !== null) void failSend(next.clientMsgId);
    sends =
      result.error === null
        ? sends.filter((p) => p.clientMsgId !== next.clientMsgId)
        : sends.map((p) => (p.clientMsgId === next.clientMsgId ? { ...p, failed: true } : p));
    held.set(id, sends);
  }
  if (sends.length === 0) held.delete(id);
}

async function flushAll(): Promise<void> {
  for (const id of [...held.keys()]) await flushOne(id);
}

/** One run at a time: a call during a run gets that run's end. */
export function flushWaiting(): Promise<void> {
  flushing ??= flushAll().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Takes back what the last launch left waiting on disk. */
export async function restoreSends(): Promise<void> {
  const since = epoch;
  const owner = await currentOwner();
  if (owner === null) return;
  for (const kept of await readSends(owner, new Date())) {
    const { conversationId, clientMsgId, content, at, failed } = kept;
    keepWaiting(conversationId, [{ clientMsgId, content, at, failed, waiting: !failed }], since);
  }
}

/** A quick reply from the offline card: into the queue, and tried at once. */
export async function queueQuickReply(
  conversationId: string,
  tripId: string,
  code: QuickReplyCode,
): Promise<'sent' | 'waiting' | 'failed'> {
  watchAccount();
  const since = epoch;
  const send: PendingSend = {
    clientMsgId: randomUUID(),
    content: { quickReply: code },
    at: new Date().toISOString(),
    failed: false,
    waiting: true,
  };
  await putSend(conversationId, tripId, send);
  keepWaiting(conversationId, [send], since);
  const own = () => held.get(conversationId)?.find((p) => p.clientMsgId === send.clientMsgId);
  await flushWaiting();
  // That may have been the end of a run started before this message: one more for it.
  if (own()?.failed === false) await flushWaiting();
  if (since !== epoch) return 'failed';
  const left = own();
  if (left === undefined) return 'sent';
  return left.failed ? 'failed' : 'waiting';
}

/** Mounted once, at the app's root: tries the waiting messages while the app is alive. */
export function WaitingSends(): null {
  useEffect(() => {
    watchAccount();
    void restoreSends();
    const timer = setInterval(() => void flushWaiting(), WAITING_FLUSH_MS);
    return () => clearInterval(timer);
  }, []);
  return null;
}
