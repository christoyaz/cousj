// The first run's two reads (B24; 09 §2.6: every answer is parsed with @cousj/schemas before the app sees it):
// get_my_account_state(), which the boot runner routes on (05 §6.1), and get_legal_document(kind), the texts of
// M06 and M66. Each is one call under the caller's abort signal. A server error comes back as the parsed RPC
// error (03 §1.3), so the caller can tell account_inactive or not_found from a fault; a malformed answer is
// the `unknown` error and carries nothing of what the server sent. supabase-js resolves every fault on the
// way, an abort included, so the real client's faults are told apart here (05 §4.4, §7.4): `timeout` when the
// caller's signal ended the call, `network` when no answer came, `edge_blocked` when a network filter answered
// (its support ID kept, never its page).
import { describe, expect, it } from 'vitest';
import {
  createClient,
  getLegalDocument,
  getMyAccountState,
  type AccountStateClient,
  type Database,
  type LegalDocumentClient,
} from '../index.ts';

const state = {
  status: 'active',
  suspended_until: null,
  status_changed_at: '2026-11-28T09:00:00+00:00',
  onboarded: false,
  onboarded_at: null,
  age_confirmed: false,
  documents_awaiting: [{ kind: 'charter', version: '1.0' }],
  driver_attested: false,
  roles: ['admin'],
  locale: 'en',
  accept_invites: true,
  deletion_requested_at: null,
};

const charter = {
  kind: 'charter',
  version: '1.0',
  title: 'Community charter',
  body_md: 'Be on time.',
  published_at: '2026-11-20T08:00:00+00:00',
};

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

function rpcClient(answer: Answer) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const call = (name: string, args?: unknown) => ({
    abortSignal: (signal: AbortSignal) => {
      calls.push({ name, args, signal });
      return answer();
    },
  });
  const client: AccountStateClient & LegalDocumentClient = { rpc: call };
  return { client, calls };
}

const ok =
  (data: unknown): Answer =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });
const unknownError = { code: 'unknown', params: {}, hint: null };

describe('getMyAccountState', () => {
  it('calls get_my_account_state() once, with no argument, and parses the answer', async () => {
    const { client, calls } = rpcClient(ok(state));
    const result = await getMyAccountState(client, new AbortController().signal);
    expect(result.error).toBeNull();
    expect(result.data).toEqual({
      status: 'active',
      suspendedUntil: null,
      reasonCode: null,
      statusChangedAt: '2026-11-28T09:00:00+00:00',
      onboarded: false,
      onboardedAt: null,
      ageConfirmed: false,
      documentsAwaiting: [{ kind: 'charter', version: '1.0' }],
      driverAttested: false,
      locale: 'en',
      acceptInvites: true,
      deletionRequestedAt: null,
    });
    expect(calls.map(({ name, args }) => ({ name, args }))).toEqual([
      { name: 'get_my_account_state', args: undefined },
    ]);
  });

  it("returns the server's error code, such as account_inactive for a member being deleted", async () => {
    const error = {
      code: 'PT403',
      message: 'account_inactive',
      details: '{"reason":"deleting"}',
      hint: 'errors.account_inactive',
    };
    const result = await getMyAccountState(
      rpcClient(() => Promise.resolve({ data: null, error, status: 403 })).client,
      new AbortController().signal,
    );
    expect(result).toEqual({
      data: null,
      error: {
        code: 'account_inactive',
        params: { reason: 'deleting' },
        hint: 'errors.account_inactive',
      },
    });
  });

  it('returns the unknown error on a malformed answer, and an error wins beside a good answer', async () => {
    const signal = new AbortController().signal;
    for (const data of [null, [], 'active', { ...state, status: 'deleting' }]) {
      expect(await getMyAccountState(rpcClient(ok(data)).client, signal)).toEqual({
        data: null,
        error: unknownError,
      });
    }
    const result = await getMyAccountState(
      rpcClient(() =>
        Promise.resolve({
          data: state,
          error: { code: 'PGRST301', message: 'JWT expired' },
          status: 401,
        }),
      ).client,
      signal,
    );
    expect(result).toEqual({ data: null, error: unknownError });
  });

  it("passes the caller's abort signal to the call", async () => {
    const controller = new AbortController();
    const { client, calls } = rpcClient(ok(state));
    await getMyAccountState(client, controller.signal);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.signal).toBe(controller.signal);
  });
});

describe('getLegalDocument', () => {
  it('calls get_legal_document(p_kind) once and parses the answer', async () => {
    const { client, calls } = rpcClient(ok(charter));
    const result = await getLegalDocument(client, 'charter', new AbortController().signal);
    expect(result).toEqual({
      data: {
        kind: 'charter',
        version: '1.0',
        title: 'Community charter',
        bodyMd: 'Be on time.',
        publishedAt: '2026-11-20T08:00:00+00:00',
      },
      error: null,
    });
    expect(calls.map(({ name, args }) => ({ name, args }))).toEqual([
      { name: 'get_legal_document', args: { p_kind: 'charter' } },
    ]);
  });

  it('refuses an answer of another kind than the one asked for', async () => {
    const result = await getLegalDocument(
      rpcClient(ok({ ...charter, kind: 'privacy_notice' })).client,
      'charter',
      new AbortController().signal,
    );
    expect(result).toEqual({ data: null, error: unknownError });
  });

  it('returns not_found when no text of the kind is published, and the unknown error on a malformed answer', async () => {
    const signal = new AbortController().signal;
    const error = { code: 'PT404', message: 'not_found', details: null, hint: 'errors.not_found' };
    expect(
      await getLegalDocument(
        rpcClient(() => Promise.resolve({ data: null, error, status: 404 })).client,
        'privacy_notice',
        signal,
      ),
    ).toEqual({ data: null, error: { code: 'not_found', params: {}, hint: 'errors.not_found' } });
    expect(
      await getLegalDocument(rpcClient(ok({ ...charter, title: '' })).client, 'charter', signal),
    ).toEqual({ data: null, error: unknownError });
  });

  it("passes the caller's abort signal to the call", async () => {
    const controller = new AbortController();
    const { client, calls } = rpcClient(ok(charter));
    await getLegalDocument(client, 'licences', controller.signal);
    expect(calls[0]?.signal).toBe(controller.signal);
    expect(calls[0]?.args).toEqual({ p_kind: 'licences' });
  });
});

describe('the typed client', () => {
  it('fits both readers as it is (checked by tsc)', () => {
    const client = createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const accountReader: AccountStateClient = client;
    const legalReader: LegalDocumentClient = client;
    expect(accountReader).toBe(client);
    expect(legalReader).toBe(client);
  });
});

// The real client, with a fetch that plays each fault: what supabase-js really hands back, not a model of it.
type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function realClient(fetch: Fetch) {
  return createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch },
  });
}

const answer =
  (body: string, status: number, type: string): Fetch =>
  () =>
    Promise.resolve(new Response(body, { status, headers: { 'Content-Type': type } }));

// An F5-style block page, as such a filter answers by default: 200 OK, text/html (01 §7.4).
const blockPage = (supportId: string) =>
  `<html><head><title>Request Rejected</title></head><body>The requested URL was rejected. Please ` +
  `consult with your administrator.<br><br>Your support ID is: ${supportId}<br><br>` +
  `<a href="javascript:history.back();">[Go Back]</a></body></html>`;

describe('a fault on the way, through the real client', () => {
  it('is timeout when the caller aborts the call, and it resolves rather than rejects', async () => {
    const controller = new AbortController();
    let started: () => void = () => undefined;
    const sent = new Promise<void>((resolve) => {
      started = resolve;
    });
    // A fetch that never answers until the caller's time limit ends it, as a stalled server does.
    const hanging: Fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('This operation was aborted', 'AbortError'));
        });
        started();
      });
    const pending = getMyAccountState(realClient(hanging), controller.signal);
    await sent;
    controller.abort();
    expect(await pending).toEqual({
      data: null,
      error: { code: 'timeout', params: {}, hint: null, status: 0 },
    });
  });

  it('is network when the fetch fails before any answer', async () => {
    const offline: Fetch = () => Promise.reject(new TypeError('Network request failed'));
    expect(await getMyAccountState(realClient(offline), new AbortController().signal)).toEqual({
      data: null,
      error: { code: 'network', params: {}, hint: null, status: 0 },
    });
  });

  it("is edge_blocked on a filter's HTML page at 200 OK, with its support ID and none of the page", async () => {
    const result = await getMyAccountState(
      realClient(answer(blockPage('18286135669409816411'), 200, 'text/html; charset=utf-8')),
      new AbortController().signal,
    );
    expect(result).toEqual({
      data: null,
      error: {
        code: 'edge_blocked',
        params: { supportId: '18286135669409816411' },
        hint: null,
        status: 200,
      },
    });
    expect(JSON.stringify(result)).not.toContain('rejected');
  });

  it("is edge_blocked on the filter's JSON 403, with its support_id", async () => {
    const result = await getLegalDocument(
      realClient(
        answer('{"code":"edge_blocked","support_id":"a1b2-c3d4"}', 403, 'application/json'),
      ),
      'charter',
      new AbortController().signal,
    );
    expect(result).toEqual({
      data: null,
      error: { code: 'edge_blocked', params: { supportId: 'a1b2-c3d4' }, hint: null, status: 403 },
    });
    // A filter that sends its support_id without our code is a block too: the server never sends one.
    expect(
      await getMyAccountState(
        realClient(answer('{"support_id":"1234567890"}', 403, 'application/json')),
        new AbortController().signal,
      ),
    ).toEqual({
      data: null,
      error: { code: 'edge_blocked', params: { supportId: '1234567890' }, hint: null, status: 403 },
    });
  });

  it('is edge_blocked on an HTML error page, and keeps no support ID that is not plain', async () => {
    const signal = new AbortController().signal;
    expect(
      await getMyAccountState(
        realClient(answer('<html><body>Bad gateway</body></html>', 502, 'text/html')),
        signal,
      ),
    ).toEqual({ data: null, error: { code: 'edge_blocked', params: {}, hint: null, status: 502 } });
    for (const supportId of ['<script>', 'a'.repeat(65), 42]) {
      const body = JSON.stringify({ code: 'edge_blocked', support_id: supportId });
      expect(
        await getMyAccountState(realClient(answer(body, 403, 'application/json')), signal),
      ).toEqual({
        data: null,
        error: { code: 'edge_blocked', params: {}, hint: null, status: 403 },
      });
    }
    for (const supportId of ['x'.repeat(65), '1'.repeat(65), '']) {
      expect(
        await getMyAccountState(realClient(answer(blockPage(supportId), 200, 'text/html')), signal),
      ).toEqual({
        data: null,
        error: { code: 'edge_blocked', params: {}, hint: null, status: 200 },
      });
    }
  });

  it('is edge_blocked on a plain-text page at 200 OK, which no JSON answer can be', async () => {
    expect(
      await getMyAccountState(
        realClient(answer('Access denied by policy', 200, 'text/plain')),
        new AbortController().signal,
      ),
    ).toEqual({ data: null, error: { code: 'edge_blocked', params: {}, hint: null, status: 200 } });
  });

  it("reads a page's support ID only from its first 16 KB", async () => {
    const page = `<html><body>${' '.repeat(16 * 1024)}Your support ID is: 123</body></html>`;
    expect(
      await getMyAccountState(
        realClient(answer(page, 200, 'text/html')),
        new AbortController().signal,
      ),
    ).toEqual({ data: null, error: { code: 'edge_blocked', params: {}, hint: null, status: 200 } });
  });

  it("keeps our own JSON 403 the server's error, and any other JSON error unknown", async () => {
    const signal = new AbortController().signal;
    const inactive = JSON.stringify({
      code: 'PT403',
      message: 'account_inactive',
      details: null,
      hint: 'errors.account_inactive',
    });
    expect(
      await getMyAccountState(realClient(answer(inactive, 403, 'application/json')), signal),
    ).toEqual({
      data: null,
      error: { code: 'account_inactive', params: {}, hint: 'errors.account_inactive' },
    });
    // The gateway's own JSON error, such as a refused key: a fault, not a block.
    expect(
      await getMyAccountState(
        realClient(answer('{"message":"Invalid API key"}', 401, 'application/json')),
        signal,
      ),
    ).toEqual({ data: null, error: unknownError });
    expect(
      await getMyAccountState(
        realClient(answer('{"status":"x"}', 200, 'application/json')),
        signal,
      ),
    ).toEqual({ data: null, error: unknownError });
  });
});
