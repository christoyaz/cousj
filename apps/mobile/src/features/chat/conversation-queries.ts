// M42's data hook (B35 part 3c; 05 M42, §8 `conversation:<id>`; 05 §2: a screen calls hooks from here, never
// `supabase`). useConversation(id, focused):
// - reads the newest 30 messages (list_messages) under 05 §4.4's 10 s and holds them oldest first, under the
//   thread's header (the other member, the trip, open or read-only);
// - joins the thread's topic; each message.created, and each rejoin after the topic was lost, reads what is
//   newer than the newest id a read brought (`after`, page after page; my own stored sends never move it), never the event's text, which it has none of
//   (02 §7.2); an event during a read reads once more after it, one during the first read once that is in;
//   every page's header replaces the one held, so a thread that turned read-only shows it;
// - says `reconnecting` (05 M42 S-OFF: the subtle "Reconnecting…" line) once the topic has been away 5 s;
// - shows a body or a quick reply at once as a pending message under a client_msg_id made once for it, so a
//   retry, or a copy the live read brings first, is one message (02 §6.5.2); sends go one at a time, in the
//   order written (B35 part 3d); one without network or without an answer in time waits, with those behind
//   it, and goes again on each rejoin of the topic, after each read that came back, on the next send and every
//   10 s while the screen is open (05 §9.1: "retried with the same client_msg_id when back online"); one the
//   server refused stays, failed, for Retry, and the refusal is `refusal`, which the screen words (03 §4.8:
//   "never blocks silently"), while those behind it still go;
// - reads older pages (`before` the oldest id held, 30 at a time) when asked, and says whether more lie
//   beyond them (`older`); an older page never moves the cursor of the live reads (B35 part 3d);
// - while focused and the app is in front, moves the read marker up to the newest id each time a message of theirs is newer than the
//   last mark (mark_conversation_read never moves it back).
// Everything still running when the screen goes is aborted and its answer dropped; the topic is left. What is
// still unsent goes to waiting-sends.ts, in memory, which sends it while the chat is closed and gives it back
// when it opens (05 §9.1; X7 brings the durable queue, §9.3). Nothing is sent that its bubble did not show.
import type { MessageContent, MessagePageQuery, RpcResult } from '@cousj/api-client';
import type { Conversation, Message } from '@cousj/schemas';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppActive } from '../../lib/app-active';
import type { AppError } from '../../lib/errors';
import { directSource, type ThreadHead, type ThreadPage, type ThreadSource } from './thread-source';
import { keepWaiting, takeWaiting, waitingEpoch, watchAccount } from './waiting-sends';

export const CONVERSATION_READ_TIMEOUT_MS = 10_000;
export const RECONNECTING_AFTER_MS = 5_000;
/** How long a read of newer messages that got no answer waits before it is made again. */
export const REREAD_AFTER_MS = 10_000;
/** How long a send without network waits before it goes again, when nothing brought the network back first. */
export const QUEUED_RETRY_MS = 10_000;
const FIRST_PAGE = 30;
const NEWER_PAGE = 100;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A message of mine the server has not stored yet (sending), or did not (failed). */
export interface PendingSend {
  clientMsgId: string;
  content: MessageContent;
  /** When it was written, ISO 8601: the time its bubble shows. */
  at: string;
  /** Refused by the server: it waits for Retry. */
  failed: boolean;
  /** No network or no answer in time: it goes again by itself (B35 part 3d). */
  waiting: boolean;
}

/** The pages older than those held: some (`more`), being read, a read that failed, or none. */
export type OlderPages = 'more' | 'loading' | 'failed' | 'none';

interface Thread<C extends ThreadHead = Conversation> {
  conversation: C;
  /** Oldest first, one per id. */
  messages: readonly Message[];
  /** In the order they were written. */
  pending: readonly PendingSend[];
  /** Why the server refused the last send, for the screen to say; null once another send starts. */
  refusal: AppError | null;
  older: OlderPages;
}

export type ConversationQuery<C extends ThreadHead = Conversation> =
  | { status: 'loading' }
  | { status: 'notFound' }
  | { status: 'error'; error: AppError; retrying: boolean }
  | ({ status: 'ready'; reconnecting: boolean } & Thread<C>);

type Held<C extends ThreadHead> =
  Exclude<ConversationQuery, { status: 'ready' }> | ({ status: 'ready' } & Thread<C>);

const FAILED: AppError = { code: 'unknown', params: {} };

/** A call's answer, or the `unknown` error of a client that threw. */
type Settled<T> = { data: T; error: null } | { data: null; error: AppError };

/** What one screen's thread holds outside React's state: the source of every update (see `update`). */
interface Session<C extends ThreadHead> {
  id: string;
  alive: boolean;
  thread: Thread<C> | null;
  /** A message.created came before the first read was in. */
  missed: boolean;
  lost: boolean;
  /** The topic has been joined once: the first join reads what was stored before it (nothing replays it). */
  joinedOnce: boolean;
  /** A read of newer messages got no answer: it is read again after a pause, until one answers. */
  rereadTimer: ReturnType<typeof setTimeout> | null;
  fetching: boolean;
  again: boolean;
  /**
   * The newest id a read brought: the next `after`. A send's stored message never moves it, or a message of
   * theirs with a lower id, not read yet, would be skipped (review round 1, F1).
   */
  cursor: number | undefined;
  /** The id the read marker was last moved to. */
  marked: number;
  /** A send is out: the next one waits for its answer. */
  sending: boolean;
  /** The next try of the waiting sends. */
  retryTimer: ReturnType<typeof setTimeout> | null;
  controllers: Set<AbortController>;
  /** Leaves the thread's topic. */
  leave: () => void;
}

/** Runs one call under the time limit, aborted with the session; a call that throws reads as `unknown`. */
async function timed<C extends ThreadHead, T>(
  session: Session<C>,
  call: (signal: AbortSignal) => Promise<RpcResult<T>>,
): Promise<Settled<T>> {
  const controller = new AbortController();
  session.controllers.add(controller);
  const timer = setTimeout(() => controller.abort(), CONVERSATION_READ_TIMEOUT_MS);
  try {
    return await call(controller.signal);
  } catch {
    return { data: null, error: FAILED };
  } finally {
    clearTimeout(timer);
    session.controllers.delete(controller);
  }
}

/** The messages held and those read, one per id, oldest first; the pending sends they answer leave. */
function merged<C extends ThreadHead>(thread: Thread<C>, page: ThreadPage<C>): Thread<C> {
  const byId = new Map(thread.messages.map((message) => [message.id, message]));
  for (const message of page.messages) byId.set(message.id, message);
  const stored = new Set(
    page.messages.flatMap((m) => (m.mine && m.clientMsgId ? [m.clientMsgId] : [])),
  );
  return {
    ...thread,
    conversation: page.conversation,
    messages: [...byId.values()].sort((a, b) => a.id - b.id),
    pending: thread.pending.filter((send) => !stored.has(send.clientMsgId)),
  };
}

const newestId = (messages: readonly Message[]) => messages.at(-1)?.id;

const anyWaiting = <C extends ThreadHead>(session: Session<C>) =>
  session.thread?.pending.some((p) => p.waiting) ?? false;

/** The thread with one send changed. */
function withSend<C extends ThreadHead>(
  thread: Thread<C>,
  clientMsgId: string,
  change: Partial<PendingSend>,
): Thread<C> {
  return {
    ...thread,
    pending: thread.pending.map((p) => (p.clientMsgId === clientMsgId ? { ...p, ...change } : p)),
  };
}

/** Not a refusal: no network or no answer in time, which the failed bubble and its Retry already say. */
const NO_ANSWER = new Set<string>(['network', 'timeout']);
/** A read behind the screen is made again also when a filter or an unreadable answer stood in the way. */
const READ_AGAIN = new Set<string>([...NO_ANSWER, 'edge_blocked', 'unknown']);

export function useConversation<C extends ThreadHead = Conversation>(
  conversationId: string,
  focused: boolean,
  // The same object for the screen's life.
  source: ThreadSource<C> = directSource as unknown as ThreadSource<C>,
): {
  query: ConversationQuery<C>;
  retry: () => void;
  send: (content: MessageContent) => void;
  resend: (clientMsgId: string) => void;
  loadOlder: () => void;
} {
  const valid = UUID.test(conversationId);
  const [held, setHeld] = useState<{ id: string; query: Held<C> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The thread whose topic is joined, and the one whose topic has been away 5 s.
  const [joinedTo, setJoinedTo] = useState<string | null>(null);
  const [slowFor, setSlowFor] = useState<string | null>(null);
  const sessionRef = useRef<Session<C> | null>(null);

  const update = useCallback((session: Session<C>, change: (thread: Thread<C>) => Thread<C>) => {
    if (!session.alive || session.thread === null) return;
    session.thread = change(session.thread);
    setHeld({ id: session.id, query: { status: 'ready', ...session.thread } });
  }, []);

  // A refusal that says the thread is no longer the caller's: nothing of it stays on screen, waits, or is heard.
  const dropIfGone = useCallback(
    (session: Session<C>, error: AppError): boolean => {
      if (!session.alive || !source.gone?.(error)) return false;
      session.alive = false;
      session.thread = null;
      if (session.retryTimer !== null) clearTimeout(session.retryTimer);
      if (session.rereadTimer !== null) clearTimeout(session.rereadTimer);
      session.leave();
      for (const controller of session.controllers) controller.abort();
      setHeld({ id: session.id, query: { status: 'notFound' } });
      return true;
    },
    [source],
  );

  // Sends the pending messages one at a time, oldest first; see the header for what happens on a failure.
  const pump = useCallback(
    async (session: Session<C>) => {
      if (session.sending) return;
      session.sending = true;
      if (session.retryTimer !== null) clearTimeout(session.retryTimer);
      session.retryTimer = null;
      try {
        for (;;) {
          const next = session.thread?.pending.find((p) => !p.failed);
          if (!session.alive || next === undefined) return;
          if (next.waiting)
            update(session, (thread) => withSend(thread, next.clientMsgId, { waiting: false }));
          const result = await timed(session, (signal) =>
            source.send(session.id, next.content, next.clientMsgId, signal),
          );
          if (!session.alive) return;
          if (result.error !== null && dropIfGone(session, result.error)) return;
          if (result.error === null) {
            const stored: Message = {
              id: result.data.messageId,
              kind: next.content.quickReply === undefined ? 'text' : 'quick_reply',
              body: next.content.body ?? null,
              quickReplyCode: next.content.quickReply ?? null,
              removed: false,
              createdAt: result.data.createdAt,
              mine: true,
              clientMsgId: next.clientMsgId,
            };
            update(session, (thread) =>
              merged(thread, {
                conversation: thread.conversation,
                messages: [stored],
                hasMore: false,
              }),
            );
          } else if (NO_ANSWER.has(result.error.code)) {
            update(session, (thread) => ({
              ...thread,
              pending: thread.pending.map((p) => (p.failed ? p : { ...p, waiting: true })),
            }));
            session.retryTimer = setTimeout(() => {
              session.retryTimer = null;
              void pump(session);
            }, QUEUED_RETRY_MS);
            return;
          } else {
            const refusal = result.error;
            update(session, (thread) => ({
              ...withSend(thread, next.clientMsgId, { failed: true }),
              refusal,
            }));
          }
        }
      } finally {
        session.sending = false;
      }
    },
    [dropIfGone, source, update],
  );

  const readNewer = useCallback(
    async (session: Session<C>) => {
      if (session.fetching) {
        session.again = true;
        return;
      }
      session.fetching = true;
      try {
        do {
          session.again = false;
          let more = true;
          while (more && session.alive && session.thread !== null) {
            const after = session.cursor;
            const query: MessagePageQuery =
              after === undefined ? { limit: NEWER_PAGE } : { after, limit: NEWER_PAGE };
            const result = await timed(session, (signal) => source.list(session.id, query, signal));
            if (result.error !== null) {
              if (dropIfGone(session, result.error)) break;
              // The event that asked for this read is not replayed: a read that got no answer is made again, so the
              // message is not left unseen until the next one arrives (one timer, no polling while reads answer).
              if (READ_AGAIN.has(result.error.code) && session.rereadTimer === null) {
                session.rereadTimer = setTimeout(() => {
                  session.rereadTimer = null;
                  if (session.alive) void readNewer(session);
                }, REREAD_AFTER_MS);
              }
              break;
            }
            session.cursor =
              Math.max(session.cursor ?? 0, ...result.data.messages.map((m) => m.id)) || undefined;
            update(session, (thread) => merged(thread, result.data));
            if (session.rereadTimer !== null) clearTimeout(session.rereadTimer);
            session.rereadTimer = null;
            // A read that came back: the network is there, so the waiting sends go.
            if (anyWaiting(session)) void pump(session);
            more = after !== undefined && result.data.hasMore;
          }
        } while (session.again && session.alive);
      } finally {
        session.fetching = false;
      }
    },
    [dropIfGone, pump, source, update],
  );

  useEffect(() => {
    if (!valid) return undefined;
    const session: Session<C> = {
      id: conversationId,
      alive: true,
      thread: null,
      missed: false,
      lost: false,
      joinedOnce: false,
      rereadTimer: null,
      fetching: false,
      again: false,
      cursor: undefined,
      marked: 0,
      sending: false,
      retryTimer: null,
      controllers: new Set(),
      leave: () => undefined,
    };
    sessionRef.current = session;
    watchAccount();
    const epoch = waitingEpoch();
    const topic = source.subscribe(conversationId, {
      onMessageCreated: () => {
        if (session.thread === null) session.missed = true;
        else void readNewer(session);
      },
      onStatus: (status) => {
        if (!session.alive) return;
        if (status === 'lost') {
          session.lost = true;
          setJoinedTo(null);
          return;
        }
        setJoinedTo(conversationId);
        setSlowFor(null);
        // A message stored before the topic first joined is never announced to it: the first join reads once, as a
        // rejoin does.
        const first = !session.joinedOnce;
        session.joinedOnce = true;
        if (session.thread === null) {
          if (first) session.missed = true;
        } else if (session.lost || first) void readNewer(session);
        if (anyWaiting(session)) void pump(session);
      },
    });
    session.leave = () => topic?.unsubscribe();
    void timed(session, (signal) =>
      source.list(conversationId, { limit: FIRST_PAGE }, signal),
    ).then((result) => {
      if (!session.alive) return;
      if (result.error !== null) {
        const query: Held<C> =
          result.error.code === 'not_found'
            ? { status: 'notFound' }
            : { status: 'error', error: result.error, retrying: false };
        setHeld({ id: conversationId, query });
        return;
      }
      session.cursor = result.data.messages[0]?.id;
      // What was left unsent here, less what a send whose answer was lost did store. In a chat closed since,
      // it shows as not sent.
      const open = result.data.conversation.state === 'open';
      const stored = new Set(result.data.messages.map((m) => m.clientMsgId));
      const left = takeWaiting(conversationId)
        .filter((p) => !stored.has(p.clientMsgId))
        .map((p) => (open && !p.failed ? { ...p, waiting: true } : { ...p, failed: true }));
      session.thread = {
        conversation: result.data.conversation,
        messages: [...result.data.messages].reverse(),
        pending: left,
        refusal: null,
        older: result.data.hasMore ? 'more' : 'none',
      };
      update(session, (thread) => thread);
      if (anyWaiting(session)) void pump(session);
      if (session.missed) void readNewer(session);
    });
    return () => {
      session.alive = false;
      keepWaiting(
        session.id,
        session.thread?.pending ?? [],
        epoch,
        source as unknown as ThreadSource,
      );
      if (session.retryTimer !== null) clearTimeout(session.retryTimer);
      if (session.rereadTimer !== null) clearTimeout(session.rereadTimer);
      topic?.unsubscribe();
      for (const controller of session.controllers) controller.abort();
    };
  }, [conversationId, valid, attempt, pump, readNewer, source, update]);

  // "Reconnecting…" once the topic has been away 5 s (05 M42 S-OFF).
  const joined = joinedTo === conversationId;
  useEffect(() => {
    if (joined || !valid) return undefined;
    const timer = setTimeout(() => setSlowFor(conversationId), RECONNECTING_AFTER_MS);
    return () => clearTimeout(timer);
  }, [joined, valid, conversationId]);

  // Back in front: read what came while away (05 §8).
  const appActive = useAppActive();
  const wasActive = useRef(appActive);
  useEffect(() => {
    const returned = appActive && !wasActive.current;
    wasActive.current = appActive;
    const session = sessionRef.current;
    if (!returned || session === null) return;
    // Before the first read is in, the return reads once more after it, as an event would.
    if (session.thread === null) session.missed = true;
    else void readNewer(session);
  }, [appActive, readNewer]);

  // The read marker, while focused and the app is in front, when a message of theirs is newer than the last mark.
  const seen = focused && appActive;
  const query = held?.id === conversationId ? held.query : null;
  const messages = query?.status === 'ready' ? query.messages : null;
  useEffect(() => {
    const session = sessionRef.current;
    if (!seen || messages === null || session === null || !session.alive) return;
    const theirs = messages.findLast((message) => !message.mine)?.id ?? 0;
    const newest = newestId(messages) ?? 0;
    if (theirs <= session.marked) return;
    const before = session.marked;
    session.marked = newest;
    void timed(session, (signal) => source.markRead(session.id, newest, signal)).then((result) => {
      if (result.error !== null && dropIfGone(session, result.error)) return;
      // A mark that failed is tried again on the next render that sees the thread focused.
      if (result.error !== null && session.marked === newest) session.marked = before;
    });
  }, [seen, messages, source, dropIfGone]);

  const send = useCallback(
    (content: MessageContent) => {
      const session = sessionRef.current;
      if (session?.thread?.conversation.state !== 'open') return;
      const pending: PendingSend = {
        clientMsgId: randomUUID(),
        content,
        at: new Date().toISOString(),
        failed: false,
        waiting: false,
      };
      update(session, (thread) => ({
        ...thread,
        pending: [...thread.pending, pending],
        refusal: null,
      }));
      void pump(session);
    },
    [pump, update],
  );

  const resend = useCallback(
    (clientMsgId: string) => {
      const session = sessionRef.current;
      const failed = session?.thread?.pending.find(
        (p) => p.clientMsgId === clientMsgId && p.failed,
      );
      if (session === null || failed === undefined) return;
      update(session, (thread) => ({
        ...withSend(thread, clientMsgId, { failed: false }),
        refusal: null,
      }));
      void pump(session);
    },
    [pump, update],
  );

  const loadOlder = useCallback(() => {
    const session = sessionRef.current;
    const thread = session?.thread;
    if (session === null || !thread || (thread.older !== 'more' && thread.older !== 'failed')) {
      return;
    }
    const before = thread.messages[0]?.id;
    if (before === undefined) return;
    update(session, (held) => ({ ...held, older: 'loading' }));
    void timed(session, (signal) =>
      source.list(session.id, { before, limit: FIRST_PAGE }, signal),
    ).then((result) => {
      if (result.error !== null && dropIfGone(session, result.error)) return;
      update(session, (held) =>
        result.error === null
          ? {
              // An older page's header can be older than the one a newer read brought: keep the held one.
              ...merged(held, { ...result.data, conversation: held.conversation }),
              older: result.data.hasMore ? 'more' : 'none',
            }
          : { ...held, older: 'failed' },
      );
    });
  }, [dropIfGone, source, update]);

  const retry = useCallback(() => {
    setHeld((last) =>
      last?.query.status === 'error' ? { ...last, query: { ...last.query, retrying: true } } : last,
    );
    setAttempt((count) => count + 1);
  }, []);

  let shown: ConversationQuery<C>;
  if (!valid) shown = { status: 'notFound' };
  else if (query === null) shown = { status: 'loading' };
  else if (query.status === 'ready') {
    shown = { ...query, reconnecting: !joined && slowFor === conversationId };
  } else shown = query;
  return { query: shown, retry, send, resend, loadOlder };
}
