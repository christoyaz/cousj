// The M43 inbox's data hooks (B25; 05 §2: screens call hooks from `queries.ts`, never `supabase`; 05 M43,
// §7.2; S0-121). The route hands their answers to the pure InboxScreen. useInbox reads the newest page with
// list_notifications under 05 §6.1's 10 s limit and aborts what is in flight when the inbox closes. It holds
// the rows as they were when the inbox opened: marking them read refetches nothing, so the rows that were new
// keep their dot for this visit. markAllSeen marks every unread row read (`mark_notifications_read('all')`),
// once per visit and best effort, never before the newest page has answered. useBellCount reads
// get_unread_counts for Home's bell. The calls and their parsing are @cousj/api-client's; a client that
// throws reads as the `unknown` error. Both read again when the shell hears a notification.created, or joins the
// user: topic (lib/notification-signal, useNotificationTopic): the inbox open on the screen takes the new rows in
// front of the ones it holds, and marks them read as it did the rest, since the member sees them.
import {
  getUnreadCounts,
  listNotifications,
  markNotificationsRead,
  type InboxNotification,
  type MarkNotificationsReadClient,
  type NotificationListClient,
  type ReadError,
  type RpcResult,
  type UnreadCountsClient,
} from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { signalRead, useNotificationTick, useReadTick } from '../../lib/notification-signal';

/** 05 §6.1's limit: a call that has not answered in 10 s is aborted and reads as `timeout`. */
export const INBOX_TIMEOUT_MS = 10_000;

/** The part of the Supabase client the inbox uses. */
export type InboxClient = NotificationListClient & MarkNotificationsReadClient;

export type InboxQueryState =
  | { kind: 'loading' }
  | { kind: 'error'; error: AppError; retrying: boolean }
  | {
      kind: 'ready';
      /** Newest first, as they were when fetched: a row's `readAt` is not updated by this visit's mark. */
      notifications: readonly InboxNotification[];
      /** Older rows remain; loadOlder asks for them. */
      hasMore: boolean;
      loadingOlder: boolean;
      /** The last older page's error; the rows stay and loadOlder asks again. */
      olderError: AppError | null;
    };

export interface InboxQuery {
  state: InboxQueryState;
  /** Asks for the newest page again after an error; does nothing otherwise. */
  retry(): void;
  /** Asks for the page before the last row held, when there is one and none is loading. */
  loadOlder(): void;
  /**
   * Marks every unread row read, the first time it is called in this visit; never shows a failure. Called
   * while the newest page loads (or after it failed), the mark waits for the page to show, or for the inbox
   * to close, so the page's new rows keep their dot.
   */
  markAllSeen: () => void;
}

export interface BellCount {
  /** The caller's unread inbox rows: null until the first read answers; a failed read keeps the last. */
  count: number | null;
  refetch: () => void;
}

type Outcome<T> = { data: T; error: null } | { data: null; error: AppError };

/** One mount of a hook: its calls in flight, aborted when it ends, and whether it has ended. */
interface Life {
  ended: boolean;
  live: Set<AbortController>;
}

const LOADING: InboxQueryState = { kind: 'loading' };
const UNKNOWN: AppError = { code: 'unknown', params: {} };
// Before the first mount's effect runs, nothing is in flight and no answer is kept.
const UNMOUNTED: Life = { ended: true, live: new Set() };

function begin(): Life {
  return { ended: false, live: new Set() };
}

function end(life: Life): void {
  life.ended = true;
  for (const controller of life.live) controller.abort();
}

function appError({ code, params }: ReadError): AppError {
  return { code, params: { ...params } };
}

/**
 * One call under the 10 s limit. With a life, its controller is in that life while it runs, so the end of
 * the mount aborts it. Never rejects: a client that throws is the `unknown` error.
 */
async function timed<T>(
  call: (signal: AbortSignal) => Promise<RpcResult<T>>,
  life: Life | null,
): Promise<Outcome<T>> {
  const controller = new AbortController();
  life?.live.add(controller);
  const timer = setTimeout(() => controller.abort(), INBOX_TIMEOUT_MS);
  try {
    const result = await call(controller.signal);
    return result.error === null
      ? { data: result.data, error: null }
      : { data: null, error: appError(result.error) };
  } catch {
    return { data: null, error: UNKNOWN };
  } finally {
    clearTimeout(timer);
    life?.live.delete(controller);
  }
}

export function useInbox(client: InboxClient): InboxQuery {
  const [state, setState] = useState<InboxQueryState>(LOADING);
  // The state as last set, for the callbacks, which run between renders.
  const current = useRef<InboxQueryState>(LOADING);
  const life = useRef<Life>(UNMOUNTED);
  // markAllSeen was called in this visit; the mark was sent.
  const wanted = useRef(false);
  const marked = useRef(false);
  // The visit's first mark waits for a read of the newest page again (see `refresh`): markAllSeen sends nothing meanwhile.
  const firstPending = useRef(false);
  // Counts the replacements of the held rows; an older page asked for before one is dropped when it answers.
  const replaced = useRef(0);

  // Sends the mark once, when it is wanted. Not tied to the mount: leaving the inbox at once still marks it
  // read. Its outcome is not shown.
  const mark = useCallback(() => {
    if (!wanted.current || marked.current) return;
    marked.current = true;
    // The bell reads again once this has answered, whatever it answered: a timed-out mark may have landed.
    void timed((signal) => markNotificationsRead(client, null, signal), null).then(signalRead);
  }, [client]);
  // The mark the end of the mount sends; set from an effect, since refs are not written while rendering.
  const markOnClose = useRef(mark);

  const put = useCallback((run: Life, next: InboxQueryState) => {
    if (run.ended) return;
    current.current = next;
    setState(next);
  }, []);

  // The newest page again, its rows not yet held put in front of the held ones (a notification came in while the
  // inbox is open); older pages already loaded stay as they are. A failed read changes nothing: the next signal,
  // or the next visit, reads again. Rows that came in are marked read, as the visit's first mark did for the rest.
  // `first`: the visit's mark is still unsent (the signal came while the page loaded); it goes only once this read
  // has answered, for the reason `shown` gives, whatever the answer was.
  const refresh = useCallback(
    (run: Life, first = false) => {
      void timed((signal) => listNotifications(client, {}, signal), run).then(({ data }) => {
        // The run ended (closed, or a new client began): the close, or the new run's page, sends the mark.
        if (run.ended) return;
        if (first) firstPending.current = false;
        const held = current.current;
        const fresh =
          data === null || held.kind !== 'ready'
            ? []
            : data.notifications.filter(
                (notification) => !held.notifications.some((known) => known.id === notification.id),
              );
        if (data !== null && held.kind === 'ready' && fresh.length > 0) {
          // A whole page of new rows with more behind it: rows between it and the held ones could be missed, so
          // the newest page replaces the held ones (the member scrolls for the older ones again).
          const gap = data.hasMore && fresh.length === data.notifications.length;
          if (gap) replaced.current += 1;
          put(
            run,
            gap
              ? {
                  ...held,
                  notifications: data.notifications,
                  hasMore: true,
                  loadingOlder: false,
                  olderError: null,
                }
              : { ...held, notifications: [...fresh, ...held.notifications] },
          );
          if (!run.ended) marked.current = false;
        }
        if (first || fresh.length > 0) mark();
      });
    },
    [client, mark, put],
  );
  // A signal that came while the newest page was still loading: the page may have missed that row.
  const stale = useRef(false);

  // Puts the newest page's state. The mark waits for a ready page: sent while the page loads, it could reach
  // the server first and the page would come back with every row read, so no dot would show.
  const shown = useCallback(
    (run: Life, next: InboxQueryState) => {
      put(run, next);
      if (!run.ended && next.kind === 'ready') {
        // A signal came while this page loaded: it may have missed that row, so the page is read again before the
        // mark goes, or the missed row could come back already read.
        if (stale.current) {
          stale.current = false;
          firstPending.current = true;
          refresh(run, true);
        } else mark();
      }
    },
    [mark, put, refresh],
  );

  // The newest page's state; the caller puts it, from the answer's callback.
  const newest = useCallback(
    async (run: Life): Promise<InboxQueryState> => {
      const { data, error } = await timed((signal) => listNotifications(client, {}, signal), run);
      return data === null
        ? { kind: 'error', error, retrying: false }
        : {
            kind: 'ready',
            notifications: data.notifications,
            hasMore: data.hasMore,
            loadingOlder: false,
            olderError: null,
          };
    },
    [client],
  );

  useEffect(() => {
    const run = begin();
    life.current = run;
    firstPending.current = false;
    void newest(run).then((next) => shown(run, next));
    return () => end(run);
  }, [newest, shown]);

  useEffect(() => {
    markOnClose.current = mark;
  }, [mark]);

  // A new notification came in (or the user: topic joined again): read the newest page again once the held one
  // is shown. While the page loads, or after it failed, the signal is kept for the page that is shown next.
  const tick = useNotificationTick();
  const seenTick = useRef(tick);
  useEffect(() => {
    if (seenTick.current === tick) return;
    seenTick.current = tick;
    if (current.current.kind === 'ready') refresh(life.current);
    else stale.current = true;
  }, [tick, refresh]);

  // Only when the inbox closes (a new client starts a new page instead): a mark still waiting goes now, as
  // the page in flight has just been aborted.
  useEffect(() => () => markOnClose.current(), []);

  const retry = useCallback(() => {
    const now = current.current;
    if (now.kind !== 'error' || now.retrying) return;
    const run = life.current;
    put(run, { ...now, retrying: true });
    void newest(run).then((next) => shown(run, next));
  }, [newest, put, shown]);

  const loadOlder = useCallback(() => {
    const now = current.current;
    if (now.kind !== 'ready' || !now.hasMore || now.loadingOlder) return;
    const last = now.notifications[now.notifications.length - 1];
    if (last === undefined) return;
    const run = life.current;
    const generation = replaced.current;
    put(run, { ...now, loadingOlder: true, olderError: null });
    void timed((signal) => listNotifications(client, { before: last.id }, signal), run).then(
      ({ data, error }) => {
        const held = current.current;
        if (held.kind !== 'ready' || generation !== replaced.current) return;
        const settled = { ...held, loadingOlder: false };
        if (data !== null) {
          put(run, {
            ...settled,
            notifications: [...held.notifications, ...data.notifications],
            hasMore: data.hasMore,
          });
        } else if (error.code === 'not_found') {
          // The cursor is no longer one of the caller's rows: nothing older is reachable.
          put(run, { ...settled, hasMore: false });
        } else {
          put(run, { ...settled, olderError: error });
        }
      },
    );
  }, [client, put]);

  const markAllSeen = useCallback(() => {
    wanted.current = true;
    if (current.current.kind === 'ready' && !firstPending.current) mark();
  }, [mark]);

  return { state, retry, loadOlder, markAllSeen };
}

export function useBellCount(client: UnreadCountsClient): BellCount {
  const [count, setCount] = useState<number | null>(null);
  const life = useRef<Life>(UNMOUNTED);
  // Only the newest read sets the count, so an older one that answers late is dropped.
  const latest = useRef(0);

  // One read; the count it sets, from the answer's callback, when it is still the newest of a live mount.
  const read = useCallback(
    (run: Life) => {
      latest.current += 1;
      const ticket = latest.current;
      void timed((signal) => getUnreadCounts(client, signal), run).then(({ data }) => {
        if (!run.ended && ticket === latest.current && data !== null) setCount(data.notifications);
      });
    },
    [client],
  );

  useEffect(() => {
    const run = begin();
    life.current = run;
    read(run);
    return () => end(run);
  }, [read]);

  // A new notification came in (or the user: topic joined again): the count is read again.
  const tick = useNotificationTick();
  const seenTick = useRef(tick);
  // And after the inbox's mark answered, so a count read before it committed does not stay.
  const reads = useReadTick();
  const seenReads = useRef(reads);
  useEffect(() => {
    if (seenTick.current === tick && seenReads.current === reads) return;
    seenTick.current = tick;
    seenReads.current = reads;
    read(life.current);
  }, [tick, reads, read]);

  const refetch = useCallback(() => {
    read(life.current);
  }, [read]);

  return { count, refetch };
}
