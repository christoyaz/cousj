// The M43 inbox's data hooks (B25; 05 M43, §2, §6.1, §7.2; S0-121): useInbox reads the newest page with
// list_notifications under the 10 s limit, aborts it on unmount, and holds the rows as they were when the inbox
// opened, so the rows that were new keep their dot for this visit; markAllSeen marks every row read once per
// visit, best effort, never before the newest page has answered and still when the inbox closes; useBellCount
// reads get_unread_counts for Home's bell. The clients are fakes of the api-client's Client interfaces, so
// these tests run with no server.
import type { UnreadCountsClient } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import { signalNotification } from '../../../lib/notification-signal';
import { INBOX_TIMEOUT_MS, useBellCount, useInbox, type InboxClient } from '../queries';

type Answer = { data: unknown; error: unknown; status: number };
type Reply = (signal: AbortSignal) => Promise<Answer>;
type Name = 'list_notifications' | 'mark_notifications_read' | 'get_unread_counts';

const newestId = '6f1c2a4e-8b3d-4f5a-9c7e-1d2b3a4c5e6f';
const lastId = 'a3b5c7d9-1e2f-4a6b-8c0d-2e4f6a8b0c1d';
const olderId = '2c4e6a8b-1d3f-4b5c-9d7e-8f0a1b2c3d4e';

const row = (id: string, readAt: string | null) => ({
  id,
  type: 'request.created',
  ctx: { request_id: '7b9d1f3a-5c7e-4a9b-8d1f-3a5c7e9b1d2f' },
  deep_link: null,
  created_at: '2026-12-02T07:15:00+00:00',
  read_at: readAt,
});

const parsed = (id: string, readAt: string | null) => ({
  id,
  type: 'request.created',
  ctx: { request_id: '7b9d1f3a-5c7e-4a9b-8d1f-3a5c7e9b1d2f' },
  createdAt: '2026-12-02T07:15:00+00:00',
  readAt,
});

const firstPage = {
  notifications: [row(newestId, null), row(lastId, '2026-12-01T09:00:00+00:00')],
  has_more: true,
};
const olderPage = { notifications: [row(olderId, null)], has_more: false };

const ok =
  (data: unknown): Reply =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });
const serverError =
  (code: string, status = 400): Reply =>
  () =>
    Promise.resolve({
      data: null,
      error: { code: 'PT400', message: code, details: null, hint: `errors.${code}` },
      status,
    });
// postgrest-js's answer when the fetch fails, an abort included: status 0, never a rejection.
const noNetwork: Reply = () =>
  Promise.resolve({
    data: null,
    error: { message: 'TypeError: Network request failed' },
    status: 0,
  });
const silent: Reply = (signal) =>
  new Promise<Answer>((resolve) => {
    signal.addEventListener('abort', () =>
      resolve({ data: null, error: { message: 'AbortError: Aborted' }, status: 0 }),
    );
  });
const throws: Reply = () => Promise.reject(new Error('client set to throw'));

/** A reply the test settles itself, so the hook can be seen between the call and its answer. */
function held() {
  let settle: (answer: Answer) => void = () => undefined;
  const reply: Reply = () =>
    new Promise<Answer>((resolve) => {
      settle = resolve;
    });
  return { reply, answer: (data: unknown) => settle({ data, error: null, status: 200 }) };
}

/** A fake client: each call takes the next reply queued for its name; an unexpected call rejects. */
function fakeClient(replies: Partial<Record<Name, Reply[]>>) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: InboxClient & UnreadCountsClient = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push({ name, args, signal });
        const reply = replies[name as Name]?.shift();
        return reply === undefined
          ? Promise.reject(new Error(`unexpected ${name}`))
          : reply(signal);
      },
    }),
  };
  const named = (name: Name) => calls.filter((call) => call.name === name);
  return { client, calls, named };
}

/** Lets the pending answers settle inside act. */
const settled = () => act(async () => {});

/** Runs a hook's callback inside act, then lets what it started settle. */
const step = (run: () => unknown) =>
  act(async () => {
    run();
    await Promise.resolve();
  });

const ready = (notifications: unknown[], hasMore: boolean) => ({
  kind: 'ready',
  notifications,
  hasMore,
  loadingOlder: false,
  olderError: null,
});

describe('useInbox', () => {
  it('loads the newest page once, with no cursor, and shows its rows', async () => {
    const { client, named } = fakeClient({ list_notifications: [ok(firstPage)] });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    expect(result.current.state).toEqual(
      ready([parsed(newestId, null), parsed(lastId, '2026-12-01T09:00:00+00:00')], true),
    );
    expect(named('list_notifications').map((call) => call.args)).toEqual([{}]);
  });

  it('is loading until the page answers', async () => {
    const page = held();
    const { client } = fakeClient({ list_notifications: [page.reply] });
    const { result } = await renderHook(() => useInbox(client));
    expect(result.current.state).toEqual({ kind: 'loading' });
    await step(() => page.answer({ notifications: [], has_more: false }));
    expect(result.current.state).toEqual(ready([], false));
  });

  it('gives up after 10 s: the call is aborted and the state is the timeout error', async () => {
    jest.useFakeTimers();
    try {
      const { client, named } = fakeClient({ list_notifications: [silent] });
      const { result } = await renderHook(() => useInbox(client));
      await act(async () => {
        await jest.advanceTimersByTimeAsync(INBOX_TIMEOUT_MS - 1);
      });
      expect(result.current.state).toEqual({ kind: 'loading' });
      expect(named('list_notifications')[0]?.signal.aborted).toBe(false);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1);
      });
      expect(named('list_notifications')[0]?.signal.aborted).toBe(true);
      expect(result.current.state).toEqual({
        kind: 'error',
        error: { code: 'timeout', params: {} },
        retrying: false,
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('aborts the call in flight when the inbox closes, and sends no mark it was not asked for', async () => {
    const page = held();
    const { client, named } = fakeClient({ list_notifications: [page.reply] });
    const { unmount } = await renderHook(() => useInbox(client));
    const signal = named('list_notifications')[0]?.signal;
    expect(signal?.aborted).toBe(false);
    await unmount();
    expect(signal?.aborted).toBe(true);
    await step(() => page.answer(firstPage));
    expect(named('mark_notifications_read')).toHaveLength(0);
  });

  it('keeps nothing of a call made with a client it no longer uses', async () => {
    const stale = held();
    const first = fakeClient({ list_notifications: [stale.reply] });
    const second = fakeClient({
      list_notifications: [ok({ notifications: [row(olderId, null)], has_more: false })],
    });
    const { result, rerender } = await renderHook(
      ({ client }: { client: InboxClient }) => useInbox(client),
      { initialProps: { client: first.client } },
    );
    await rerender({ client: second.client });
    await settled();
    expect(first.named('list_notifications')[0]?.signal.aborted).toBe(true);
    expect(result.current.state).toEqual(ready([parsed(olderId, null)], false));
    // The replaced client's page answers late: it changes nothing.
    await step(() => stale.answer(firstPage));
    expect(result.current.state).toEqual(ready([parsed(olderId, null)], false));
  });

  it('sends a mark asked for on opening only once the newest page has answered, so its rows keep their dot', async () => {
    const page = held();
    const { client, calls } = fakeClient({
      list_notifications: [page.reply],
      mark_notifications_read: [ok({ marked: 1 })],
    });
    const { result } = await renderHook(() => useInbox(client));
    await step(() => result.current.markAllSeen());
    expect(result.current.state).toEqual({ kind: 'loading' });
    expect(calls.map((call) => call.name)).toEqual(['list_notifications']);
    await step(() => page.answer(firstPage));
    await settled();
    expect(calls.map((call) => call.name)).toEqual([
      'list_notifications',
      'mark_notifications_read',
    ]);
    expect(result.current.state).toEqual(
      ready([parsed(newestId, null), parsed(lastId, '2026-12-01T09:00:00+00:00')], true),
    );
  });

  it('holds the mark through a failed page, and sends it once a retry shows the rows', async () => {
    const { client, named } = fakeClient({
      list_notifications: [noNetwork, ok(firstPage)],
      mark_notifications_read: [ok({ marked: 1 })],
    });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => result.current.markAllSeen());
    await settled();
    expect(named('mark_notifications_read')).toHaveLength(0);
    await step(() => result.current.retry());
    await settled();
    expect(named('mark_notifications_read')).toHaveLength(1);
    expect(result.current.state).toEqual(
      ready([parsed(newestId, null), parsed(lastId, '2026-12-01T09:00:00+00:00')], true),
    );
  });

  it('still marks the inbox read when it closes before the page answers, and does not abort the mark', async () => {
    const page = held();
    const mark = held();
    const { client, named } = fakeClient({
      list_notifications: [page.reply],
      mark_notifications_read: [mark.reply],
    });
    const { result, unmount } = await renderHook(() => useInbox(client));
    await step(() => result.current.markAllSeen());
    expect(named('mark_notifications_read')).toHaveLength(0);
    await unmount();
    expect(named('list_notifications')[0]?.signal.aborted).toBe(true);
    expect(named('mark_notifications_read')).toHaveLength(1);
    expect(named('mark_notifications_read')[0]?.signal.aborted).toBe(false);
    // The held calls answer, so no 10 s timer outlives the test.
    await step(() => page.answer(firstPage));
    await step(() => mark.answer({ marked: 1 }));
    expect(named('mark_notifications_read')).toHaveLength(1);
  });

  it('sends a mark asked for before a client change only once the new client has answered', async () => {
    const stale = held();
    const fresh = held();
    const first = fakeClient({ list_notifications: [stale.reply] });
    const second = fakeClient({
      list_notifications: [fresh.reply],
      mark_notifications_read: [ok({ marked: 1 })],
    });
    const { result, rerender } = await renderHook(
      ({ client }: { client: InboxClient }) => useInbox(client),
      { initialProps: { client: first.client } },
    );
    await step(() => result.current.markAllSeen());
    await rerender({ client: second.client });
    await settled();
    expect(first.named('list_notifications')[0]?.signal.aborted).toBe(true);
    expect(second.named('list_notifications')).toHaveLength(1);
    expect(first.named('mark_notifications_read')).toHaveLength(0);
    expect(second.named('mark_notifications_read')).toHaveLength(0);
    // The replaced client's page answers late: it sends no mark either.
    await step(() => stale.answer(firstPage));
    expect(first.named('mark_notifications_read')).toHaveLength(0);
    expect(second.named('mark_notifications_read')).toHaveLength(0);
    await step(() => fresh.answer(firstPage));
    await settled();
    expect(first.named('mark_notifications_read')).toHaveLength(0);
    expect(second.named('mark_notifications_read').map((call) => call.args)).toEqual([{}]);
  });

  it('does not abort a mark in flight when the inbox closes', async () => {
    const mark = held();
    const { client, named } = fakeClient({
      list_notifications: [ok(firstPage)],
      mark_notifications_read: [mark.reply],
    });
    const { result, unmount } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => result.current.markAllSeen());
    expect(named('mark_notifications_read')).toHaveLength(1);
    await unmount();
    expect(named('mark_notifications_read')[0]?.signal.aborted).toBe(false);
    expect(named('mark_notifications_read')).toHaveLength(1);
    // The held mark answers, so no 10 s timer outlives the test.
    await step(() => mark.answer({ marked: 1 }));
  });

  it('gives the mark up after 10 s, like every call, and changes nothing', async () => {
    jest.useFakeTimers();
    try {
      const { client, named } = fakeClient({
        list_notifications: [ok(firstPage)],
        mark_notifications_read: [silent],
      });
      const { result } = await renderHook(() => useInbox(client));
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      const before = result.current.state;
      expect(before).toMatchObject({ kind: 'ready' });
      await step(() => result.current.markAllSeen());
      await act(async () => {
        await jest.advanceTimersByTimeAsync(INBOX_TIMEOUT_MS - 1);
      });
      expect(named('mark_notifications_read')[0]?.signal.aborted).toBe(false);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1);
      });
      expect(named('mark_notifications_read')[0]?.signal.aborted).toBe(true);
      expect(result.current.state).toBe(before);
    } finally {
      jest.useRealTimers();
    }
  });

  it('holds the rows as they were when the inbox opened: marking them read keeps their dot', async () => {
    const { client, named } = fakeClient({
      list_notifications: [ok(firstPage)],
      mark_notifications_read: [ok({ marked: 1 })],
    });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    const before = result.current.state;
    await step(() => result.current.markAllSeen());
    await settled();
    expect(named('mark_notifications_read')).toHaveLength(1);
    expect(result.current.state).toBe(before);
    expect(result.current.state).toEqual(
      ready([parsed(newestId, null), parsed(lastId, '2026-12-01T09:00:00+00:00')], true),
    );
    expect(named('list_notifications')).toHaveLength(1);
  });

  it("marks every row read once per visit, with no ids (the server's 'all'), however often it is called", async () => {
    const { client, named } = fakeClient({
      list_notifications: [ok(firstPage)],
      mark_notifications_read: [ok({ marked: 1 })],
    });
    const { result, rerender } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => {
      result.current.markAllSeen();
      result.current.markAllSeen();
    });
    await rerender({});
    await step(() => result.current.markAllSeen());
    await settled();
    expect(named('mark_notifications_read').map((call) => call.args)).toEqual([{}]);
  });

  it('marks on a best-effort basis: a failed or thrown mark changes nothing and is not tried again', async () => {
    for (const reply of [serverError('account_inactive', 403), noNetwork, throws]) {
      const { client, named } = fakeClient({
        list_notifications: [ok(firstPage)],
        mark_notifications_read: [reply],
      });
      const { result } = await renderHook(() => useInbox(client));
      await settled();
      const before = result.current.state;
      await step(() => result.current.markAllSeen());
      await settled();
      await step(() => result.current.markAllSeen());
      await settled();
      expect(named('mark_notifications_read')).toHaveLength(1);
      expect(result.current.state).toBe(before);
    }
  });

  it('shows the error, then retries: retrying while the call runs, ready when it answers', async () => {
    const again = held();
    const { client, named } = fakeClient({ list_notifications: [noNetwork, again.reply] });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    expect(result.current.state).toEqual({
      kind: 'error',
      error: { code: 'network', params: {} },
      retrying: false,
    });
    await step(() => result.current.retry());
    expect(result.current.state).toEqual({
      kind: 'error',
      error: { code: 'network', params: {} },
      retrying: true,
    });
    // A second tap while the retry runs sends nothing more.
    await step(() => result.current.retry());
    expect(named('list_notifications')).toHaveLength(2);
    await step(() => again.answer({ notifications: [row(newestId, null)], has_more: false }));
    expect(result.current.state).toEqual(ready([parsed(newestId, null)], false));
  });

  it("shows a failed retry's own error, with retrying over", async () => {
    const { client } = fakeClient({
      list_notifications: [noNetwork, serverError('account_inactive', 403)],
    });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => result.current.retry());
    await settled();
    expect(result.current.state).toEqual({
      kind: 'error',
      error: { code: 'account_inactive', params: {} },
      retrying: false,
    });
  });

  it('does not retry a page that loaded', async () => {
    const { client, named } = fakeClient({ list_notifications: [ok(firstPage)] });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => result.current.retry());
    expect(named('list_notifications')).toHaveLength(1);
  });

  it('reads a client that throws, or a malformed answer, as the unknown error', async () => {
    const thrown = fakeClient({ list_notifications: [throws] });
    const first = await renderHook(() => useInbox(thrown.client));
    await settled();
    expect(first.result.current.state).toEqual({
      kind: 'error',
      error: { code: 'unknown', params: {} },
      retrying: false,
    });

    const malformed = fakeClient({ list_notifications: [ok({ notifications: 'none' })] });
    const second = await renderHook(() => useInbox(malformed.client));
    await settled();
    expect(second.result.current.state).toEqual({
      kind: 'error',
      error: { code: 'unknown', params: {} },
      retrying: false,
    });
  });

  it('loads older rows before the last one held, and adds them below', async () => {
    const older = held();
    const { client, named } = fakeClient({ list_notifications: [ok(firstPage), older.reply] });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => result.current.loadOlder());
    expect(result.current.state).toMatchObject({ kind: 'ready', loadingOlder: true });
    // A second call while the page loads sends nothing more.
    await step(() => result.current.loadOlder());
    expect(named('list_notifications').map((call) => call.args)).toEqual([
      {},
      { p_before: lastId },
    ]);
    await step(() => older.answer(olderPage));
    expect(result.current.state).toEqual(
      ready(
        [
          parsed(newestId, null),
          parsed(lastId, '2026-12-01T09:00:00+00:00'),
          parsed(olderId, null),
        ],
        false,
      ),
    );
    // The end of the list: nothing more is asked.
    await step(() => result.current.loadOlder());
    expect(named('list_notifications')).toHaveLength(2);
  });

  it('reads not_found on the cursor as the end of the list, keeping the rows', async () => {
    const { client } = fakeClient({
      list_notifications: [ok(firstPage), serverError('not_found', 404)],
    });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => result.current.loadOlder());
    await settled();
    expect(result.current.state).toEqual(
      ready([parsed(newestId, null), parsed(lastId, '2026-12-01T09:00:00+00:00')], false),
    );
  });

  it('keeps the rows on a failed older page, shows its error, and lets it be asked again', async () => {
    const { client, named } = fakeClient({
      list_notifications: [ok(firstPage), noNetwork, ok(olderPage)],
    });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => result.current.loadOlder());
    await settled();
    expect(result.current.state).toEqual({
      ...ready([parsed(newestId, null), parsed(lastId, '2026-12-01T09:00:00+00:00')], true),
      olderError: { code: 'network', params: {} },
    });
    await step(() => result.current.loadOlder());
    await settled();
    expect(named('list_notifications').map((call) => call.args)).toEqual([
      {},
      { p_before: lastId },
      { p_before: lastId },
    ]);
    expect(result.current.state).toMatchObject({ kind: 'ready', hasMore: false, olderError: null });
  });

  it('loads no older page before the first one, or when the first says there is none', async () => {
    const page = held();
    const { client, named } = fakeClient({ list_notifications: [page.reply] });
    const { result } = await renderHook(() => useInbox(client));
    await step(() => result.current.loadOlder());
    await step(() => page.answer({ notifications: [row(newestId, null)], has_more: false }));
    await step(() => result.current.loadOlder());
    expect(named('list_notifications')).toHaveLength(1);
  });
});

describe('useBellCount', () => {
  it("reads the bell's count, and reads it again on refetch", async () => {
    const first = held();
    const { client, named } = fakeClient({
      get_unread_counts: [first.reply, ok({ notifications: 0 })],
    });
    const { result } = await renderHook(() => useBellCount(client));
    expect(result.current.count).toBeNull();
    await step(() => first.answer({ notifications: 3 }));
    expect(result.current.count).toBe(3);
    await step(() => result.current.refetch());
    await settled();
    expect(result.current.count).toBe(0);
    expect(named('get_unread_counts')).toHaveLength(2);
  });

  it('keeps the last count when a read fails, throws or is malformed', async () => {
    const { client } = fakeClient({
      get_unread_counts: [ok({ notifications: 2 }), noNetwork, throws, ok({ notifications: -1 })],
    });
    const { result } = await renderHook(() => useBellCount(client));
    await settled();
    for (let i = 0; i < 3; i += 1) {
      await step(() => result.current.refetch());
      await settled();
      expect(result.current.count).toBe(2);
    }
  });

  it('shows the newest read when two overlap', async () => {
    const slow = held();
    const { client } = fakeClient({
      get_unread_counts: [ok({ notifications: 1 }), slow.reply, ok({ notifications: 5 })],
    });
    const { result } = await renderHook(() => useBellCount(client));
    await settled();
    await step(() => result.current.refetch());
    await step(() => result.current.refetch());
    await settled();
    expect(result.current.count).toBe(5);
    await step(() => slow.answer({ notifications: 4 }));
    expect(result.current.count).toBe(5);
  });

  it('gives up after 10 s, and aborts the read when Home closes', async () => {
    jest.useFakeTimers();
    try {
      const timed = fakeClient({ get_unread_counts: [silent] });
      const first = await renderHook(() => useBellCount(timed.client));
      await act(async () => {
        await jest.advanceTimersByTimeAsync(INBOX_TIMEOUT_MS);
      });
      expect(timed.named('get_unread_counts')[0]?.signal.aborted).toBe(true);
      expect(first.result.current.count).toBeNull();
    } finally {
      jest.useRealTimers();
    }
    const page = held();
    const closed = fakeClient({ get_unread_counts: [page.reply] });
    const second = await renderHook(() => useBellCount(closed.client));
    await second.unmount();
    expect(closed.named('get_unread_counts')[0]?.signal.aborted).toBe(true);
    await step(() => page.answer({ notifications: 7 }));
    expect(second.result.current.count).toBeNull();
  });
});

describe('a notification coming in (B25; the shell signals it, lib/notification-signal)', () => {
  const freshId = '9d8c7b6a-5e4f-4d3c-8b2a-1f0e9d8c7b6a';

  it('the bell reads its count again on each signal, and not for one raised before it mounted', async () => {
    signalNotification();
    const { client, named } = fakeClient({
      get_unread_counts: [
        ok({ notifications: 1 }),
        ok({ notifications: 2 }),
        ok({ notifications: 3 }),
      ],
    });
    const { result } = await renderHook(() => useBellCount(client));
    await settled();
    expect(named('get_unread_counts')).toHaveLength(1);
    await step(() => signalNotification());
    await settled();
    expect(result.current.count).toBe(2);
    await step(() => signalNotification());
    await settled();
    expect(result.current.count).toBe(3);
    expect(named('get_unread_counts')).toHaveLength(3);
  });

  it('the bell shows the newest read when a signal comes while an older read runs', async () => {
    const slow = held();
    const { client } = fakeClient({
      get_unread_counts: [slow.reply, ok({ notifications: 5 })],
    });
    const { result } = await renderHook(() => useBellCount(client));
    await step(() => signalNotification());
    await settled();
    expect(result.current.count).toBe(5);
    await step(() => slow.answer({ notifications: 4 }));
    expect(result.current.count).toBe(5);
  });

  it('an open inbox puts the new row in front of the rows it holds, and marks it read as the visit did', async () => {
    const { client, named } = fakeClient({
      list_notifications: [
        ok(firstPage),
        ok({ notifications: [row(freshId, null), ...firstPage.notifications], has_more: true }),
      ],
      mark_notifications_read: [ok(2), ok(1)],
    });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => result.current.markAllSeen());
    await settled();
    expect(named('mark_notifications_read')).toHaveLength(1);
    await step(() => signalNotification());
    await settled();
    expect(result.current.state).toEqual(
      ready(
        [
          parsed(freshId, null),
          parsed(newestId, null),
          parsed(lastId, '2026-12-01T09:00:00+00:00'),
        ],
        true,
      ),
    );
    // The page was read again with no cursor, and the rows that came in were marked read.
    expect(named('list_notifications').map((call) => call.args)).toEqual([{}, {}]);
    expect(named('mark_notifications_read')).toHaveLength(2);
  });

  it('keeps the older pages already loaded, and adds a row only once', async () => {
    const { client } = fakeClient({
      list_notifications: [
        ok(firstPage),
        ok(olderPage),
        ok({ notifications: [row(freshId, null), ...firstPage.notifications], has_more: true }),
        ok({ notifications: [row(freshId, null), ...firstPage.notifications], has_more: true }),
      ],
      mark_notifications_read: [ok(2), ok(1)],
    });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => result.current.loadOlder());
    await settled();
    await step(() => signalNotification());
    await settled();
    await step(() => signalNotification());
    await settled();
    expect(result.current.state).toEqual(
      ready(
        [
          parsed(freshId, null),
          parsed(newestId, null),
          parsed(lastId, '2026-12-01T09:00:00+00:00'),
          parsed(olderId, null),
        ],
        false,
      ),
    );
  });

  it('changes nothing when the read fails or brings no new row, and sends no second mark', async () => {
    const { client, named } = fakeClient({
      list_notifications: [ok(firstPage), noNetwork, ok(firstPage)],
      mark_notifications_read: [ok(2)],
    });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => result.current.markAllSeen());
    await settled();
    const shown = result.current.state;
    await step(() => signalNotification());
    await settled();
    await step(() => signalNotification());
    await settled();
    expect(result.current.state).toBe(shown);
    expect(named('mark_notifications_read')).toHaveLength(1);
  });

  it('a signal while the first page loads is answered once the page is shown, in case it missed the row', async () => {
    const first = held();
    const { client, named } = fakeClient({
      list_notifications: [
        first.reply,
        ok({ notifications: [row(freshId, null), ...firstPage.notifications], has_more: true }),
      ],
      mark_notifications_read: [ok(3)],
    });
    const { result } = await renderHook(() => useInbox(client));
    await step(() => signalNotification());
    expect(named('list_notifications')).toHaveLength(1);
    await step(() => first.answer(firstPage));
    await settled();
    expect(named('list_notifications')).toHaveLength(2);
    expect(result.current.state).toEqual(
      ready(
        [
          parsed(freshId, null),
          parsed(newestId, null),
          parsed(lastId, '2026-12-01T09:00:00+00:00'),
        ],
        true,
      ),
    );
  });

  it("a signal while the first page loads: the page is read again before the visit's mark goes", async () => {
    const first = held();
    const { client, calls } = fakeClient({
      list_notifications: [
        first.reply,
        ok({ notifications: [row(freshId, null), ...firstPage.notifications], has_more: true }),
      ],
      mark_notifications_read: [ok(3)],
    });
    const { result } = await renderHook(() => useInbox(client));
    await step(() => result.current.markAllSeen());
    await step(() => signalNotification());
    await step(() => first.answer(firstPage));
    await settled();
    expect(calls.map((call) => call.name)).toEqual([
      'list_notifications',
      'list_notifications',
      'mark_notifications_read',
    ]);
  });

  it("a signal while the first page loads, and the read again fails: the visit's mark still goes once", async () => {
    const first = held();
    const { client, named } = fakeClient({
      list_notifications: [first.reply, noNetwork],
      mark_notifications_read: [ok(2)],
    });
    const { result } = await renderHook(() => useInbox(client));
    await step(() => result.current.markAllSeen());
    await step(() => signalNotification());
    await step(() => first.answer(firstPage));
    await settled();
    expect(named('mark_notifications_read')).toHaveLength(1);
  });

  it('a whole new page with more behind it replaces the held rows, so none in between are missed', async () => {
    const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
    const { client } = fakeClient({
      list_notifications: [
        ok(firstPage),
        ok({ notifications: ids.map((id) => row(id, null)), has_more: true }),
      ],
    });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => signalNotification());
    await settled();
    expect(result.current.state).toEqual(
      ready(
        ids.map((id) => parsed(id, null)),
        true,
      ),
    );
  });

  it("the route's second markAllSeen, once the page shows, sends nothing while the read again is pending", async () => {
    const first = held();
    const again = held();
    const { client, calls } = fakeClient({
      list_notifications: [first.reply, again.reply],
      mark_notifications_read: [ok(3), ok(1)],
    });
    const { result } = await renderHook(() => useInbox(client));
    await step(() => result.current.markAllSeen());
    await step(() => signalNotification());
    await step(() => first.answer(firstPage));
    await step(() => result.current.markAllSeen());
    expect(calls.map((call) => call.name)).toEqual(['list_notifications', 'list_notifications']);
    await step(() =>
      again.answer({
        notifications: [row(freshId, null), ...firstPage.notifications],
        has_more: true,
      }),
    );
    await settled();
    expect(calls.map((call) => call.name)).toEqual([
      'list_notifications',
      'list_notifications',
      'mark_notifications_read',
    ]);
  });

  it('an older page asked for before a whole new page replaced the held rows is dropped when it answers', async () => {
    const older = held();
    const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
    const { client } = fakeClient({
      list_notifications: [
        ok(firstPage),
        older.reply,
        ok({ notifications: ids.map((id) => row(id, null)), has_more: true }),
      ],
    });
    const { result } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => result.current.loadOlder());
    await step(() => signalNotification());
    await settled();
    await step(() => older.answer(olderPage));
    expect(result.current.state).toEqual(
      ready(
        ids.map((id) => parsed(id, null)),
        true,
      ),
    );
  });

  it('a new client while the read again is pending: the old visit sends no mark before the new page shows', async () => {
    const first = held();
    const old = fakeClient({
      list_notifications: [first.reply, silent],
      mark_notifications_read: [ok(1)],
    });
    const page = held();
    const next = fakeClient({ list_notifications: [page.reply], mark_notifications_read: [ok(1)] });
    const { result, rerender } = await renderHook(
      ({ client }: { client: InboxClient }) => useInbox(client),
      { initialProps: { client: old.client } },
    );
    await step(() => result.current.markAllSeen());
    await step(() => signalNotification());
    await step(() => first.answer(firstPage));
    await act(async () => {
      await rerender({ client: next.client });
    });
    await settled();
    expect(old.named('mark_notifications_read')).toHaveLength(0);
    expect(next.named('mark_notifications_read')).toHaveLength(0);
  });

  it('a read that comes back after the inbox closed changes nothing', async () => {
    const late = held();
    const { client } = fakeClient({ list_notifications: [ok(firstPage), late.reply] });
    const { result, unmount } = await renderHook(() => useInbox(client));
    await settled();
    await step(() => signalNotification());
    await unmount();
    await step(() => late.answer({ notifications: [row(freshId, null)], has_more: false }));
    expect(result.current.state).toEqual(
      ready([parsed(newestId, null), parsed(lastId, '2026-12-01T09:00:00+00:00')], true),
    );
  });
});
