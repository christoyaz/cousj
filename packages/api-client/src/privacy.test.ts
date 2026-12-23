// The privacy centre's reads (B43; 09 §2.6: every answer is parsed with @cousj/schemas before the app sees it):
// list_my_consents(), M59's list. One call under the caller's abort signal; a server error comes back parsed
// (03 §1.3), a malformed answer is the `unknown` error.
import { describe, expect, it } from 'vitest';
import {
  getDataExport,
  getPrivacySummary,
  listMyConsents,
  requestDataExport,
  signDataExport,
  type ConsentsClient,
  type DataExportClient,
  type ExportFunctionClient,
} from '../index.ts';

const entry = {
  purpose: 'notifications',
  state: 'withdrawn',
  version: 'notifications@v1',
  at: '2026-12-01T08:00:00+00:00',
  current_version: 'notifications@v1',
  up_to_date: false,
};

function client(answer: { data: unknown; error: unknown; status: number }) {
  const calls: string[] = [];
  const fake: ConsentsClient = {
    rpc(name) {
      calls.push(name);
      return { abortSignal: () => Promise.resolve(answer) };
    },
  };
  return { fake, calls };
}

describe('listMyConsents', () => {
  it('calls list_my_consents() once and parses the answer', async () => {
    const { fake, calls } = client({ data: [entry], error: null, status: 200 });
    const result = await listMyConsents(fake, new AbortController().signal);
    expect(calls).toEqual(['list_my_consents']);
    expect(result).toEqual({
      data: [
        {
          purpose: 'notifications',
          state: 'withdrawn',
          version: 'notifications@v1',
          at: '2026-12-01T08:00:00+00:00',
          currentVersion: 'notifications@v1',
          upToDate: false,
        },
      ],
      error: null,
    });
  });

  it('returns the parsed server error, and `unknown` for a malformed answer', async () => {
    const refused = client({
      data: null,
      error: {
        code: 'PT403',
        message: 'account_inactive',
        details: '{"reason": "deleting"}',
        hint: 'errors.account_inactive',
      },
      status: 403,
    });
    expect((await listMyConsents(refused.fake, new AbortController().signal)).error).toMatchObject({
      code: 'account_inactive',
    });
    const malformed = client({ data: [{ ...entry, state: 'maybe' }], error: null, status: 200 });
    expect(await listMyConsents(malformed.fake, new AbortController().signal)).toEqual({
      data: null,
      error: { code: 'unknown', params: {}, hint: null },
    });
  });
});

describe('getPrivacySummary', () => {
  it('calls get_privacy_summary() once and parses the answer', async () => {
    const calls: string[] = [];
    const fake = {
      rpc: (name: 'get_privacy_summary') => {
        calls.push(name);
        return {
          abortSignal: () =>
            Promise.resolve({
              data: { trips_months: 12, chats_read_only_hours: 168, chats_delete_days: 30 },
              error: null,
              status: 200,
            }),
        };
      },
    };
    expect(await getPrivacySummary(fake, new AbortController().signal)).toEqual({
      data: { tripsMonths: 12, chatsReadOnlyHours: 168, chatsDeleteDays: 30 },
      error: null,
    });
    expect(calls).toEqual(['get_privacy_summary']);
  });
});

const EXPORT = 'e4300000-0000-4000-8000-0000000000aa';
const exportRow = {
  export_id: EXPORT,
  status: 'preparing',
  requested_at: '2026-12-22T10:00:00+00:00',
  ready_at: null,
  expires_at: null,
};

describe('getDataExport', () => {
  function exportClient(answer: { data: unknown; error: unknown; status: number }) {
    const calls: unknown[][] = [];
    const fake: DataExportClient = {
      rpc(name, args) {
        calls.push([name, args]);
        return { abortSignal: () => Promise.resolve(answer) };
      },
    };
    return { fake, calls };
  }

  it('reads the latest export with no id, and the named one with its id', async () => {
    const { fake, calls } = exportClient({
      data: { export: exportRow, next_allowed_at: null },
      error: null,
      status: 200,
    });
    const latest = await getDataExport(fake, new AbortController().signal);
    expect(latest.data?.export?.status).toBe('preparing');
    await getDataExport(fake, new AbortController().signal, EXPORT);
    expect(calls).toEqual([
      ['get_data_export', {}],
      ['get_data_export', { p_export_id: EXPORT }],
    ]);
  });

  it('returns the parsed server error, and `unknown` for a malformed answer', async () => {
    const refused = exportClient({
      data: null,
      error: {
        code: 'PT404',
        message: 'not_found',
        details: '{"field":"export_id"}',
        hint: 'errors.not_found',
      },
      status: 404,
    });
    expect(
      (await getDataExport(refused.fake, new AbortController().signal, EXPORT)).error,
    ).toMatchObject({
      code: 'not_found',
      params: { field: 'export_id' },
    });
    const junk = exportClient({ data: { export: 3 }, error: null, status: 200 });
    expect((await getDataExport(junk.fake, new AbortController().signal)).error).toMatchObject({
      code: 'unknown',
    });
  });
});

describe('requestDataExport and signDataExport', () => {
  const ready = {
    export_id: EXPORT,
    status: 'ready',
    url: 'https://api.cousj.test/storage/v1/object/sign/exports/u/e.zip?token=t',
    url_expires_at: '2026-12-22T10:15:00.000Z',
    expires_at: '2026-12-23T10:00:05+00:00',
  };

  function fnClient(result: { data: unknown; error: unknown; response?: Response }) {
    const calls: { name: string; method: string }[] = [];
    const fake: ExportFunctionClient = {
      functions: {
        invoke(name, options) {
          calls.push({ name, method: options.method });
          return Promise.resolve(result);
        },
      },
    };
    return { fake, calls };
  }
  const refusal = (status: number, body: unknown) =>
    ({
      data: null,
      error: new Error('non-2xx'),
      response: new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
    }) as const;

  it('POSTs the request and parses a ready file, GETs a new link with the id', async () => {
    const { fake, calls } = fnClient({ data: ready, error: null });
    const made = await requestDataExport(fake, new AbortController().signal);
    expect(made.data).toMatchObject({ status: 'ready', exportId: EXPORT, url: ready.url });
    const signed = await signDataExport(fake, EXPORT, new AbortController().signal);
    expect(signed.data?.status).toBe('ready');
    expect(calls).toEqual([
      { name: 'export-my-data', method: 'POST' },
      { name: `export-my-data?export_id=${EXPORT}`, method: 'GET' },
    ]);
  });

  it('reads a failed export, and refuses a link that is not https', async () => {
    const failed = fnClient({ data: { export_id: EXPORT, status: 'failed' }, error: null });
    expect((await requestDataExport(failed.fake, new AbortController().signal)).data).toEqual({
      status: 'failed',
      exportId: EXPORT,
    });
    const http = fnClient({ data: { ...ready, url: 'http://x.test/a' }, error: null });
    expect((await requestDataExport(http.fake, new AbortController().signal)).error).toMatchObject({
      code: 'unknown',
    });
  });

  it("reads the function's refusals as the RPC errors they stand for", async () => {
    const limited = fnClient(
      refusal(429, { code: 'rate_limited', detail: { limit: 1, retry_after_s: 3600 } }),
    );
    expect(
      (await requestDataExport(limited.fake, new AbortController().signal)).error,
    ).toMatchObject({
      code: 'rate_limited',
      params: { limit: 1, retry_after_s: 3600 },
      hint: 'errors.rate_limited',
    });
    const notReady = fnClient(
      refusal(409, { code: 'invalid_state', detail: { state: 'expired' } }),
    );
    expect(
      (await signDataExport(notReady.fake, EXPORT, new AbortController().signal)).error,
    ).toMatchObject({ code: 'invalid_state', params: { state: 'expired' } });
    for (const body of [{ code: 'upstream_error' }, { code: 'unauthenticated' }, 'oops']) {
      const other = fnClient(refusal(502, body));
      expect(
        (await requestDataExport(other.fake, new AbortController().signal)).error,
      ).toMatchObject({
        code: 'unknown',
      });
    }
  });

  it('tells a filter page and a lost connection from a refusal', async () => {
    const page = fnClient(refusal(200, '<html>Your support ID is: 1234-5678</html>'));
    expect((await requestDataExport(page.fake, new AbortController().signal)).error).toMatchObject({
      code: 'edge_blocked',
    });
    const blocked = fnClient(refusal(403, { code: 'edge_blocked', support_id: 'ab-12' }));
    expect(
      (await requestDataExport(blocked.fake, new AbortController().signal)).error,
    ).toMatchObject({
      code: 'edge_blocked',
      params: { supportId: 'ab-12' },
    });
    const lost = fnClient({ data: null, error: new Error('fetch failed') });
    expect((await requestDataExport(lost.fake, new AbortController().signal)).error).toMatchObject({
      code: 'network',
    });
    const controller = new AbortController();
    controller.abort();
    expect((await requestDataExport(lost.fake, controller.signal)).error).toMatchObject({
      code: 'timeout',
    });
  });
});

describe('the answer is the export that was asked for', () => {
  const other = 'e4300000-0000-4000-8000-0000000000bb';
  it('refuses an answer for another export, from the read and from the function', async () => {
    const read: DataExportClient = {
      rpc: () => ({
        abortSignal: () =>
          Promise.resolve({
            data: { export: { ...exportRow, export_id: other }, next_allowed_at: null },
            error: null,
            status: 200,
          }),
      }),
    };
    expect((await getDataExport(read, new AbortController().signal, EXPORT)).error).toMatchObject({
      code: 'unknown',
    });
    expect((await getDataExport(read, new AbortController().signal)).data?.export?.exportId).toBe(
      other,
    );
    const fn: ExportFunctionClient = {
      functions: {
        invoke: () =>
          Promise.resolve({
            data: {
              export_id: other,
              status: 'ready',
              url: 'https://api.cousj.test/storage/v1/object/sign/exports/u/e.zip?token=t',
              url_expires_at: '2026-12-22T10:15:00.000Z',
              expires_at: '2026-12-23T10:00:05+00:00',
            },
            error: null,
          }),
      },
    };
    expect((await signDataExport(fn, EXPORT, new AbortController().signal)).error).toMatchObject({
      code: 'unknown',
    });
    expect(
      (
        await signDataExport(
          fn,
          EXPORT.toUpperCase().replace(/^E/, 'e'),
          new AbortController().signal,
        )
      ).error,
    ).toMatchObject({ code: 'unknown' });
  });
});

describe('ids are compared in lower case', () => {
  it('accepts an upper-case id for the same export, from the read and from the function', async () => {
    const upper = EXPORT.toUpperCase();
    const read: DataExportClient = {
      rpc: () => ({
        abortSignal: () =>
          Promise.resolve({
            data: { export: exportRow, next_allowed_at: null },
            error: null,
            status: 200,
          }),
      }),
    };
    expect(
      (await getDataExport(read, new AbortController().signal, upper)).data?.export?.exportId,
    ).toBe(EXPORT);
    const fn: ExportFunctionClient = {
      functions: {
        invoke: () =>
          Promise.resolve({
            data: {
              export_id: EXPORT,
              status: 'ready',
              url: 'https://api.cousj.test/storage/v1/object/sign/exports/u/e.zip?token=t',
              url_expires_at: '2026-12-22T10:15:00.000Z',
              expires_at: '2026-12-23T10:00:05+00:00',
            },
            error: null,
          }),
      },
    };
    expect((await signDataExport(fn, upper, new AbortController().signal)).data?.status).toBe(
      'ready',
    );
  });

  it('keeps a read of no export when one was named', async () => {
    const none: DataExportClient = {
      rpc: () => ({
        abortSignal: () =>
          Promise.resolve({
            data: { export: null, next_allowed_at: null },
            error: null,
            status: 200,
          }),
      }),
    };
    expect((await getDataExport(none, new AbortController().signal, EXPORT)).data).toEqual({
      export: null,
      nextAllowedAt: null,
    });
  });
});

describe('what the calls hand to the client', () => {
  it('passes the caller signal and a fully encoded id, on both paths', async () => {
    const controller = new AbortController();
    const seen: unknown[] = [];
    const fn: ExportFunctionClient = {
      functions: {
        invoke(name, options) {
          seen.push([name, options.method, options.signal === controller.signal]);
          return Promise.resolve({ data: null, error: new Error('x') });
        },
      },
    };
    await requestDataExport(fn, controller.signal);
    await signDataExport(fn, 'a&b=c#/../x', controller.signal);
    expect(seen).toEqual([
      ['export-my-data', 'POST', true],
      ['export-my-data?export_id=a%26b%3Dc%23%2F..%2Fx', 'GET', true],
    ]);
    let signalSeen: AbortSignal | undefined;
    const read: DataExportClient = {
      rpc: () => ({
        abortSignal(signal) {
          signalSeen = signal;
          return Promise.resolve({ data: null, error: null, status: 200 });
        },
      }),
    };
    await getDataExport(read, controller.signal);
    expect(signalSeen).toBe(controller.signal);
  });

  it('reads a filter page that arrives as a 2xx string, and one that arrives with a 403', async () => {
    const page = '<html>Your support ID is: 1234-5678</html>';
    const ok: ExportFunctionClient = {
      functions: { invoke: () => Promise.resolve({ data: page, error: null }) },
    };
    expect((await requestDataExport(ok, new AbortController().signal)).error).toMatchObject({
      code: 'edge_blocked',
      params: { supportId: '1234-5678' },
    });
    const refused: ExportFunctionClient = {
      functions: {
        invoke: () =>
          Promise.resolve({
            data: null,
            error: new Error('non-2xx'),
            response: new Response(page, { status: 403 }),
          }),
      },
    };
    expect(
      (await signDataExport(refused, EXPORT, new AbortController().signal)).error,
    ).toMatchObject({
      code: 'edge_blocked',
      params: { supportId: '1234-5678' },
    });
  });

  it('reads a refusal whose body could not be read as a lost connection or a timeout', async () => {
    const broken = new Response(
      new ReadableStream({
        start(controller) {
          controller.error(new Error('aborted'));
        },
      }),
      { status: 429 },
    );
    const fn: ExportFunctionClient = {
      functions: {
        invoke: () =>
          Promise.resolve({ data: null, error: new Error('non-2xx'), response: broken }),
      },
    };
    expect((await requestDataExport(fn, new AbortController().signal)).error).toMatchObject({
      code: 'network',
    });
  });

  it('reads a refusal body that is null or has no code as unknown', async () => {
    for (const body of ['null', '{"detail":{"a":1}}', '[]']) {
      const fn: ExportFunctionClient = {
        functions: {
          invoke: () =>
            Promise.resolve({
              data: null,
              error: new Error('non-2xx'),
              response: new Response(body, { status: 500 }),
            }),
        },
      };
      expect((await requestDataExport(fn, new AbortController().signal)).error).toMatchObject({
        code: 'unknown',
      });
    }
  });
});
