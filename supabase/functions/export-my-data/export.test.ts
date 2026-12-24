// export-my-data (03 §4.10, 08 §20.10, 01 §11; B43 part c): the member's call against a fake Supabase (the
// PostgREST RPCs and the Storage API). POST asks for and builds the export: request_data_export as the member,
// then svc.export_account, the zip stored at {user_id}/{export_id}.zip with the server key, svc.export_mark_ready
// and a 15-minute signed URL on the public API address; any failure closes the export as failed. GET signs a
// ready export again. The answers and the log line hold no id, token or URL. Fictitious ids and people only.
import assert from 'node:assert/strict';
import { exportHandler, type ExportConfig } from './export.ts';

const USER = '5b000000-0000-4000-8000-000000000006';
const EXPORT = 'e4300000-0000-4000-8000-0000000000aa';
const PATH = `${USER}/${EXPORT}.zip`;
const NOW = new Date('2026-12-15T18:30:00Z');
const SERVER_KEY = 'sb_secret_fixture-server-key';
const PUBLIC_KEY = 'sb_publishable_fixture-public-key';
const config: ExportConfig = {
  supabaseUrl: 'http://kong:8000',
  serverKey: SERVER_KEY,
  publicKey: PUBLIC_KEY,
  publicApiUrl: 'https://api.cousj.test',
};

const b64url = (value: object): string =>
  btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
/** A member token as the gateway passes it on (checked by the gateway and PostgREST, not by this test). */
const TOKEN = `${b64url({ alg: 'HS256' })}.${b64url({ sub: USER, role: 'authenticated' })}.fixture-signature`;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const pgError = (status: number, code: string, message: string, detail: object): Response =>
  json(status, { code, message, details: JSON.stringify(detail), hint: `errors.${message}` });

interface Call {
  method: string;
  path: string;
  apikey: string | null;
  authorization: string | null;
  profile: string | null;
  upsert: string | null;
  body: unknown;
}

/** The fake Supabase: each route answers from `answers`, or a default; every call is recorded. */
class FakeSupabase {
  calls: Call[] = [];
  stored = new Map<string, Uint8Array>();
  answers = new Map<string, () => Response>();
  readonly data = {
    format: 'cousj-export/1',
    account: { first_name: 'Maya', last_name: 'Khoury', email: 'maya@usj.test' },
    consents: [{ purpose: 'charter', action: 'grant' }],
  };

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    assert.equal(url.origin, 'http://kong:8000', 'every call goes to the internal address');
    const raw = new Uint8Array(await request.arrayBuffer());
    const isZip = request.headers.get('content-type') === 'application/zip';
    const call: Call = {
      method: request.method,
      path: url.pathname,
      apikey: request.headers.get('apikey'),
      authorization: request.headers.get('authorization'),
      profile: request.headers.get('content-profile'),
      upsert: request.headers.get('x-upsert'),
      body: isZip || raw.byteLength === 0 ? null : JSON.parse(new TextDecoder().decode(raw)),
    };
    this.calls.push(call);
    const key = `${request.method} ${url.pathname}`;
    const answer = this.answers.get(key);
    if (answer !== undefined) return answer();
    switch (key) {
      case 'POST /rest/v1/rpc/request_data_export':
        return json(200, {
          export_id: EXPORT,
          status: 'preparing',
          requested_at: NOW.toISOString(),
        });
      case 'POST /rest/v1/rpc/export_account':
        return json(200, { export_id: EXPORT, user_id: USER, data: this.data });
      case 'POST /rest/v1/rpc/export_mark_ready':
        return json(200, {
          export_id: EXPORT,
          user_id: USER,
          object_path: PATH,
          expires_at: '2026-12-16T18:30:00+00:00',
        });
      case 'POST /rest/v1/rpc/export_mark_failed':
        return json(200, { export_id: EXPORT, status: 'failed' });
      case `POST /storage/v1/object/exports/${PATH}`:
        this.stored.set(PATH, raw);
        return json(200, { Key: `exports/${PATH}` });
      case `DELETE /storage/v1/object/exports/${PATH}`:
        this.stored.delete(PATH);
        return json(200, { message: 'Successfully deleted' });
      case `POST /storage/v1/object/sign/exports/${PATH}`:
        return json(200, { signedURL: `/object/sign/exports/${PATH}?token=fixture-signed-token` });
      default:
        return json(404, { message: 'not found' });
    }
  };

  rpcs(): string[] {
    return this.calls.filter((c) => c.path.startsWith('/rest/')).map((c) => c.path.slice(13));
  }
}

function setUp(overrides: Partial<ExportConfig> = {}, maxBytes?: number, maxRawBytes?: number) {
  const fake = new FakeSupabase();
  const logs: string[] = [];
  const handler = exportHandler({
    config: { ...config, ...overrides },
    fetch: fake.fetch,
    now: () => NOW,
    log: (line) => logs.push(line),
    ...(maxBytes === undefined ? {} : { maxBytes }),
    ...(maxRawBytes === undefined ? {} : { maxRawBytes }),
  });
  return { fake, logs, handler };
}

const post = (headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` }): Request =>
  new Request('http://functions/export-my-data', { method: 'POST', headers });
const get = (query: string): Request =>
  new Request(`http://functions/export-my-data?${query}`, {
    headers: { authorization: `Bearer ${TOKEN}` },
  });

async function entries(zip: Uint8Array): Promise<Map<string, string>> {
  // The central directory, as zip.test.ts reads it, then each entry inflated.
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.byteLength - 22;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out = new Map<string, string>();
  for (let i = 0; i < count; i += 1) {
    const compressed = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const stream = new Blob([zip.subarray(start, start + compressed)])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    out.set(name, await new Response(stream).text());
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return out;
}

function assertQuietLogs(logs: string[]): void {
  assert.equal(logs.length, 1, 'one log line per call');
  for (const secret of [USER, EXPORT, 'fixture-signed-token', TOKEN, SERVER_KEY, 'Maya']) {
    assert.ok(!logs[0]?.includes(secret), `the log holds no ${secret.slice(0, 12)}…`);
  }
}

Deno.test(
  'POST builds the export, stores it under the member, and answers a 15-minute link',
  async () => {
    const { fake, logs, handler } = setUp();
    const response = await handler(post());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      export_id: EXPORT,
      status: 'ready',
      url: `https://api.cousj.test/storage/v1/object/sign/exports/${PATH}?token=fixture-signed-token`,
      url_expires_at: '2026-12-15T18:45:00.000Z',
      expires_at: '2026-12-16T18:30:00+00:00',
    });
    assert.deepEqual(fake.rpcs(), ['request_data_export', 'export_account', 'export_mark_ready']);
    const [ask, build, upload, ready, sign] = fake.calls;
    assert.equal(ask?.authorization, `Bearer ${TOKEN}`, 'the request is made as the member');
    assert.equal(ask?.apikey, PUBLIC_KEY, 'with the public key, never the server key');
    assert.equal(ask?.profile, null);
    assert.deepEqual(build?.body, { p_export_id: EXPORT });
    assert.equal(build?.apikey, SERVER_KEY);
    assert.equal(build?.profile, 'svc');
    assert.equal(upload?.path, `/storage/v1/object/exports/${PATH}`);
    assert.equal(upload?.apikey, SERVER_KEY);
    assert.deepEqual(ready?.body, { p_export_id: EXPORT, p_object_path: PATH });
    assert.deepEqual(sign?.body, { expiresIn: 900 });
    const files = await entries(fake.stored.get(PATH) ?? new Uint8Array());
    assert.deepEqual([...files.keys()], ['cousj-export.json', 'summary.html', 'README.txt']);
    assert.deepEqual(JSON.parse(files.get('cousj-export.json') ?? ''), fake.data);
    assert.ok(files.get('summary.html')?.includes('maya@usj.test'));
    assert.ok(files.get('README.txt')?.includes('cousj-export.json'));
    assertQuietLogs(logs);
  },
);

Deno.test('a refused request is answered with its code and detail; nothing is built', async () => {
  const { fake, logs, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/request_data_export', () =>
    pgError(429, 'PT429', 'rate_limited', { limit: 1, retry_after_s: 3600 }),
  );
  const response = await handler(post());
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), {
    code: 'rate_limited',
    detail: { limit: 1, retry_after_s: 3600 },
  });
  assert.deepEqual(fake.rpcs(), ['request_data_export']);
  assertQuietLogs(logs);
});

Deno.test(
  'no member token, a wrong method or a missing setting: refused before any call',
  async () => {
    const { fake, handler } = setUp();
    assert.equal((await handler(post({}))).status, 401);
    assert.equal((await handler(post({ authorization: 'Basic abc' }))).status, 401);
    assert.equal(
      (await handler(new Request('http://functions/export-my-data', { method: 'PUT' }))).status,
      405,
    );
    for (const missing of ['supabaseUrl', 'serverKey', 'publicKey', 'publicApiUrl'] as const) {
      const broken = setUp({ [missing]: undefined });
      assert.equal((await broken.handler(post())).status, 500, missing);
      assert.equal(broken.fake.calls.length, 0);
    }
    assert.equal(
      (await setUp({ publicApiUrl: 'http://api.cousj.test' }).handler(post())).status,
      500,
      'the public address must be https',
    );
    assert.equal(fake.calls.length, 0);
  },
);

for (const [name, route, status, code] of [
  ['the build', 'POST /rest/v1/rpc/export_account', 500, 'build_failed'],
  ['the upload', `POST /storage/v1/object/exports/${PATH}`, 500, 'upload_failed'],
] as const) {
  Deno.test(`a failed ${name} closes the export as failed (${code})`, async () => {
    const { fake, logs, handler } = setUp();
    fake.answers.set(route, () => json(status, { message: 'boom' }));
    const response = await handler(post());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { export_id: EXPORT, status: 'failed' });
    const failed = fake.calls.find((c) => c.path.endsWith('/export_mark_failed'));
    assert.deepEqual(failed?.body, { p_export_id: EXPORT, p_error_code: code });
    assert.equal(fake.stored.size, 0);
    assertQuietLogs(logs);
  });
}

Deno.test('a file over the limit is not stored: failed, too_large', async () => {
  const { fake, handler } = setUp({}, 200);
  assert.deepEqual(await (await handler(post())).json(), { export_id: EXPORT, status: 'failed' });
  const failed = fake.calls.find((c) => c.path.endsWith('/export_mark_failed'));
  assert.deepEqual(failed?.body, { p_export_id: EXPORT, p_error_code: 'too_large' });
  assert.equal(fake.stored.size, 0);
});

Deno.test(
  'mark_ready refused (the export failed meanwhile): the stored file is deleted',
  async () => {
    const { fake, handler } = setUp();
    fake.answers.set('POST /rest/v1/rpc/export_mark_ready', () =>
      pgError(409, 'PT409', 'invalid_state', { state: 'failed', allowed: ['building'] }),
    );
    assert.deepEqual(await (await handler(post())).json(), { export_id: EXPORT, status: 'failed' });
    assert.ok(fake.calls.some((c) => c.method === 'DELETE' && c.path.endsWith(PATH)));
    assert.equal(fake.stored.size, 0, 'no file outlives its export');
  },
);

Deno.test('GET signs a ready export again, never past its expiry', async () => {
  const { fake, logs, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/get_data_export', () =>
    json(200, {
      export: { export_id: EXPORT, status: 'ready', expires_at: '2026-12-15T18:35:00+00:00' },
      next_allowed_at: null,
    }),
  );
  const response = await handler(get(`export_id=${EXPORT}`));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    export_id: EXPORT,
    status: 'ready',
    url: `https://api.cousj.test/storage/v1/object/sign/exports/${PATH}?token=fixture-signed-token`,
    url_expires_at: '2026-12-15T18:35:00.000Z',
    expires_at: '2026-12-15T18:35:00+00:00',
  });
  const [read, sign] = fake.calls;
  assert.deepEqual(read?.body, { p_export_id: EXPORT });
  assert.equal(read?.authorization, `Bearer ${TOKEN}`, 'the member reads their own export');
  assert.deepEqual(sign?.body, { expiresIn: 300 }, 'five minutes left, five minutes of link');
  assertQuietLogs(logs);
});

Deno.test('GET of an export that is not ready, not theirs or not an id is refused', async () => {
  const { fake, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/get_data_export', () =>
    json(200, { export: { export_id: EXPORT, status: 'expired' }, next_allowed_at: null }),
  );
  const expired = await handler(get(`export_id=${EXPORT}`));
  assert.equal(expired.status, 409);
  assert.deepEqual(await expired.json(), { code: 'invalid_state', detail: { state: 'expired' } });
  fake.answers.set('POST /rest/v1/rpc/get_data_export', () =>
    pgError(404, 'PT404', 'not_found', { field: 'export_id' }),
  );
  const other = await handler(get(`export_id=${EXPORT}`));
  assert.equal(other.status, 404);
  assert.deepEqual(await other.json(), { code: 'not_found', detail: { field: 'export_id' } });
  const bad = await handler(get('export_id=../../other'));
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { code: 'invalid_input', detail: { field: 'export_id' } });
  assert.ok(!fake.calls.some((c) => c.path.includes('/sign/')), 'nothing was signed');
});

Deno.test('a build that returns another member is closed as failed: no file, no link', async () => {
  const { fake, logs, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/export_account', () =>
    json(200, {
      export_id: EXPORT,
      user_id: '5b000000-0000-4000-8000-0000000000ff',
      data: fake.data,
    }),
  );
  const response = await handler(post());
  assert.deepEqual(await response.json(), { export_id: EXPORT, status: 'failed' });
  const failed = fake.calls.find((c) => c.path.endsWith('/export_mark_failed'));
  assert.deepEqual(failed?.body, { p_export_id: EXPORT, p_error_code: 'build_failed' });
  assert.equal(fake.stored.size, 0);
  assert.ok(!fake.calls.some((c) => c.path.includes('/storage/')), 'the storage was not touched');
  assertQuietLogs(logs);
});

Deno.test('a build that answers another export is refused the same way', async () => {
  const { fake, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/export_account', () =>
    json(200, {
      export_id: 'e4300000-0000-4000-8000-0000000000bb',
      user_id: USER,
      data: fake.data,
    }),
  );
  assert.deepEqual(await (await handler(post())).json(), { export_id: EXPORT, status: 'failed' });
  assert.equal(fake.stored.size, 0);
});

Deno.test('a token that carries no member id is refused before any call', async () => {
  const { fake, handler } = setUp();
  const noSub = `${b64url({ alg: 'HS256' })}.${b64url({ role: 'authenticated' })}.sig`;
  assert.equal((await handler(post({ authorization: `Bearer ${noSub}` }))).status, 401);
  const notId = `${b64url({ alg: 'HS256' })}.${b64url({ sub: '../x' })}.sig`;
  assert.equal((await handler(post({ authorization: `Bearer ${notId}` }))).status, 401);
  assert.equal(fake.calls.length, 0);
});

Deno.test('the file is named from the token and the export, never from the request', async () => {
  const { fake, handler } = setUp();
  await handler(
    new Request(`http://functions/export-my-data?export_id=${EXPORT}&path=../x`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ user_id: 'x', path: '../y' }),
    }),
  );
  const upload = fake.calls.find(
    (c) => c.method === 'POST' && c.path.startsWith('/storage/v1/object/exports/'),
  );
  assert.equal(upload?.path, `/storage/v1/object/exports/${PATH}`);
  const ask = fake.calls[0];
  assert.deepEqual(ask?.body, {}, 'the request carries nothing from the caller');
});

Deno.test('a link the storage will not sign: ready, but a 502 so the app asks again', async () => {
  const { fake, logs, handler } = setUp();
  fake.answers.set(`POST /storage/v1/object/sign/exports/${PATH}`, () =>
    json(500, { message: 'x' }),
  );
  const response = await handler(post());
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { code: 'upstream_error' });
  assert.ok(
    !fake.calls.some((c) => c.path.endsWith('/export_mark_failed')),
    'the export stays ready',
  );
  assertQuietLogs(logs);
});

Deno.test('a signed link that points anywhere but the member file is not passed on', async () => {
  const { fake, handler } = setUp();
  fake.answers.set(`POST /storage/v1/object/sign/exports/${PATH}`, () =>
    json(200, { signedURL: '/object/sign/exports/other/other.zip?token=t' }),
  );
  assert.equal((await handler(post())).status, 502);
});

const readyRow = (status: string, expires: string) => () =>
  json(200, { export: { export_id: EXPORT, status, expires_at: expires }, next_allowed_at: null });
const signed = (fake: FakeSupabase): boolean => fake.calls.some((c) => c.path.includes('/sign/'));

Deno.test('GET signs only a ready export that has not expired', async () => {
  for (const [status, expires] of [
    ['preparing', '2026-12-16T18:30:00+00:00'],
    ['failed', '2026-12-16T18:30:00+00:00'],
    ['ready', '2026-12-15T18:30:00+00:00'],
    ['ready', '2026-12-15T18:29:00+00:00'],
    ['ready', 'not a date'],
  ] as const) {
    const { fake, handler } = setUp();
    fake.answers.set('POST /rest/v1/rpc/get_data_export', readyRow(status, expires));
    const response = await handler(get(`export_id=${EXPORT}`));
    assert.equal(response.status, 409, `${status} ${expires}`);
    assert.ok(!signed(fake), `${status} ${expires}: nothing signed`);
  }
});

Deno.test('the file is named from the token, in lower case', async () => {
  const upper = `${b64url({ alg: 'HS256' })}.${b64url({ sub: USER.toUpperCase() })}.sig`;
  const { fake, handler } = setUp();
  await handler(post({ authorization: `Bearer ${upper}` }));
  const upload = fake.calls.find((c) => c.path.startsWith('/storage/v1/object/exports/'));
  assert.equal(upload?.path, `/storage/v1/object/exports/${PATH}`);
});

Deno.test('an export that is too big as JSON is refused before it is zipped', async () => {
  const { fake, handler } = setUp({}, undefined, 100);
  assert.deepEqual(await (await handler(post())).json(), { export_id: EXPORT, status: 'failed' });
  const failed = fake.calls.find((c) => c.path.endsWith('/export_mark_failed'));
  assert.deepEqual(failed?.body, { p_export_id: EXPORT, p_error_code: 'too_large' });
  assert.equal(fake.stored.size, 0);
});

Deno.test(
  'an answer that is not an export id, or a refusal that is not one of ours, is a 502',
  async () => {
    const { fake, handler } = setUp();
    fake.answers.set('POST /rest/v1/rpc/request_data_export', () =>
      json(200, { export_id: '../x' }),
    );
    assert.equal((await handler(post())).status, 502);
    assert.equal(fake.rpcs().length, 1, 'nothing was built');
    fake.answers.set('POST /rest/v1/rpc/request_data_export', () =>
      json(500, { message: 'Internal Server Error: secret detail', details: '{"x":1}' }),
    );
    const refused = await handler(post());
    assert.equal(refused.status, 502);
    assert.deepEqual(await refused.json(), { code: 'upstream_error' });
  },
);

Deno.test('an invalid or expired token is a 401, as the app reads it', async () => {
  const { fake, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/request_data_export', () =>
    json(401, { code: 'PGRST301', message: 'JWT expired' }),
  );
  const response = await handler(post());
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { code: 'unauthenticated' });
  assert.deepEqual(fake.rpcs(), ['request_data_export']);
});

Deno.test('a file whose upload answer was lost is removed, and the export closed', async () => {
  const { fake, handler } = setUp();
  fake.answers.set(`POST /storage/v1/object/exports/${PATH}`, () => {
    fake.stored.set(PATH, new Uint8Array([1]));
    throw new Error('connection lost');
  });
  assert.deepEqual(await (await handler(post())).json(), { export_id: EXPORT, status: 'failed' });
  assert.equal(fake.stored.size, 0, 'no file outlives its export');
  const failed = fake.calls.find((c) => c.path.endsWith('/export_mark_failed'));
  assert.deepEqual(failed?.body, { p_export_id: EXPORT, p_error_code: 'upload_failed' });
});

Deno.test('a removal that fails is asked once more; the export is closed either way', async () => {
  const { fake, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/export_mark_ready', () =>
    json(409, { message: 'invalid_state', details: '{}' }),
  );
  let deletes = 0;
  fake.answers.set(`DELETE /storage/v1/object/exports/${PATH}`, () => {
    deletes += 1;
    if (deletes === 1) throw new Error('timeout');
    fake.stored.delete(PATH);
    return json(200, {});
  });
  assert.deepEqual(await (await handler(post())).json(), { export_id: EXPORT, status: 'failed' });
  assert.equal(deletes, 2);
  assert.equal(fake.stored.size, 0);
  const failed = fake.calls.find((c) => c.path.endsWith('/export_mark_failed'));
  assert.deepEqual(failed?.body, { p_export_id: EXPORT, p_error_code: 'ready_refused' });
});

Deno.test(
  'a mark_ready whose answer was lost but committed keeps the file and gives the link',
  async () => {
    const { fake, handler } = setUp();
    fake.answers.set('POST /rest/v1/rpc/export_mark_ready', () => {
      throw new Error('timeout');
    });
    fake.answers.set('POST /rest/v1/rpc/export_mark_failed', () =>
      json(409, { message: 'invalid_state', details: '{}' }),
    );
    fake.answers.set(
      'POST /rest/v1/rpc/get_data_export',
      readyRow('ready', '2026-12-16T18:30:00+00:00'),
    );
    const response = await handler(post());
    assert.equal(response.status, 200);
    const body = (await response.json()) as { status: string; url: string; expires_at: string };
    assert.equal(body.status, 'ready');
    assert.ok(body.url.startsWith('https://api.cousj.test/'));
    assert.equal(body.expires_at, '2026-12-16T18:30:00+00:00');
    assert.ok(!fake.calls.some((c) => c.method === 'DELETE'), 'the file stays');
    assert.equal(fake.stored.size, 1, 'the file stays');
  },
);

Deno.test(
  'a mark_ready that never answered and an export not ready: file removed, closed',
  async () => {
    const { fake, handler } = setUp();
    fake.answers.set('POST /rest/v1/rpc/export_mark_ready', () => json(503, { message: 'down' }));
    fake.answers.set(
      'POST /rest/v1/rpc/get_data_export',
      readyRow('failed', '2026-12-16T18:30:00+00:00'),
    );
    assert.deepEqual(await (await handler(post())).json(), { export_id: EXPORT, status: 'failed' });
    assert.equal(fake.stored.size, 0);
  },
);

Deno.test(
  'a call that throws is a 502 with no text and one quiet log line, on every route',
  async () => {
    for (const [route, request] of [
      ['POST /rest/v1/rpc/request_data_export', () => post()],
      ['POST /rest/v1/rpc/get_data_export', () => get(`export_id=${EXPORT}`)],
      [`POST /storage/v1/object/sign/exports/${PATH}`, () => get(`export_id=${EXPORT}`)],
    ] as const) {
      const { fake, logs, handler } = setUp();
      fake.answers.set(
        'POST /rest/v1/rpc/get_data_export',
        readyRow('ready', '2026-12-16T18:30:00+00:00'),
      );
      fake.answers.set(route, () => {
        throw new TypeError(`error sending request for url (http://kong:8000/${PATH})`);
      });
      const response = await handler(request());
      assert.equal(response.status, 502, route);
      assert.deepEqual(await response.json(), { code: 'upstream_error' }, route);
      assertQuietLogs(logs);
    }
  },
);

Deno.test('a failing mark_failed does not stop the answer', async () => {
  const { fake, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/export_account', () => json(500, { message: 'boom' }));
  fake.answers.set('POST /rest/v1/rpc/export_mark_failed', () => {
    throw new Error('down');
  });
  assert.deepEqual(await (await handler(post())).json(), { export_id: EXPORT, status: 'failed' });
});

Deno.test('a 5xx on mark_ready that hid a committed mark keeps the file too', async () => {
  const { fake, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/export_mark_ready', () => json(503, { message: 'down' }));
  fake.answers.set('POST /rest/v1/rpc/export_mark_failed', () =>
    json(409, { message: 'invalid_state', details: '{}' }),
  );
  fake.answers.set(
    'POST /rest/v1/rpc/get_data_export',
    readyRow('ready', '2026-12-16T18:30:00+00:00'),
  );
  const body = (await (await handler(post())).json()) as { status: string };
  assert.equal(body.status, 'ready');
  assert.equal(fake.stored.size, 1);
});

Deno.test('a refusal on mark_ready (4xx) is final: no second look, the file goes', async () => {
  const { fake, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/export_mark_ready', () =>
    json(409, { message: 'invalid_state', details: '{}' }),
  );
  fake.answers.set('POST /rest/v1/rpc/export_mark_failed', () =>
    json(409, { message: 'invalid_state', details: '{}' }),
  );
  fake.answers.set(
    'POST /rest/v1/rpc/get_data_export',
    readyRow('ready', '2026-12-16T18:30:00+00:00'),
  );
  assert.deepEqual(await (await handler(post())).json(), { export_id: EXPORT, status: 'failed' });
  assert.ok(!fake.rpcs().includes('get_data_export'), 'a 4xx is not read again');
  assert.equal(fake.stored.size, 0);
});

Deno.test(
  'a mark that closes the export first settles the race: the file goes, no read',
  async () => {
    const { fake, handler } = setUp();
    fake.answers.set('POST /rest/v1/rpc/export_mark_ready', () => json(503, { message: 'down' }));
    assert.deepEqual(await (await handler(post())).json(), { export_id: EXPORT, status: 'failed' });
    assert.ok(!fake.rpcs().includes('get_data_export'));
    assert.equal(fake.stored.size, 0);
  },
);

Deno.test('a removal that answers 500 is asked again; one that never works is logged', async () => {
  const { fake, logs, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/export_mark_ready', () =>
    json(409, { message: 'invalid_state', details: '{}' }),
  );
  let deletes = 0;
  fake.answers.set(`DELETE /storage/v1/object/exports/${PATH}`, () => {
    deletes += 1;
    return json(500, { message: 'down' });
  });
  assert.deepEqual(await (await handler(post())).json(), { export_id: EXPORT, status: 'failed' });
  assert.equal(deletes, 2);
  assert.equal(logs[0], 'export-my-data: POST 200 ready_refused_file_left');
  const again = setUp();
  again.fake.answers.set('POST /rest/v1/rpc/export_mark_ready', () =>
    json(409, { message: 'invalid_state', details: '{}' }),
  );
  let tries = 0;
  again.fake.answers.set(`DELETE /storage/v1/object/exports/${PATH}`, () => {
    tries += 1;
    if (tries === 1) return json(500, { message: 'down' });
    again.fake.stored.delete(PATH);
    return json(200, {});
  });
  await again.handler(post());
  assert.equal(again.fake.stored.size, 0);
  assert.equal(again.logs[0], 'export-my-data: POST 200 ready_refused');
});

Deno.test('a file that cannot be removed after a failed upload is logged', async () => {
  const { fake, logs, handler } = setUp();
  fake.answers.set(`POST /storage/v1/object/exports/${PATH}`, () => {
    throw new Error('lost');
  });
  fake.answers.set(`DELETE /storage/v1/object/exports/${PATH}`, () =>
    json(500, { message: 'down' }),
  );
  await handler(post());
  assert.equal(logs[0], 'export-my-data: POST 200 upload_failed_file_left');
});

Deno.test(
  'a link that throws after the export is ready is a 502; the file is stored without upsert',
  async () => {
    const { fake, handler } = setUp();
    fake.answers.set(`POST /storage/v1/object/sign/exports/${PATH}`, () => {
      throw new Error('lost');
    });
    const response = await handler(post());
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const upload = fake.calls.find((c) => c.path === `/storage/v1/object/exports/${PATH}`);
    assert.equal(upload?.upsert, 'false');
  },
);

Deno.test('the public address must be https, or http on a local run only', async () => {
  const local = setUp({ publicApiUrl: 'http://10.0.2.2:54321', allowHttp: true });
  assert.equal((await local.handler(post())).status, 200);
  const staging = setUp({ publicApiUrl: 'http://api.cousj.test', allowHttp: false });
  assert.equal((await staging.handler(post())).status, 500);
  const other = setUp({ publicApiUrl: 'ftp://api.cousj.test', allowHttp: true });
  assert.equal((await other.handler(post())).status, 500);
  assert.equal(other.fake.calls.length, 0);
});

const markReady503 = () => json(503, { message: 'down' });
const closeRefused = () => json(409, { message: 'invalid_state', details: '{}' });

Deno.test('a lost ready answer that nothing settles keeps the file and answers 502', async () => {
  for (const read of [
    () => json(401, { message: 'JWT expired' }),
    () => json(503, { message: 'down' }),
    readyRow('preparing', '2026-12-16T18:30:00+00:00'),
    () => json(200, { export: null, next_allowed_at: null }),
    () => {
      throw new Error('lost');
    },
  ]) {
    const { fake, logs, handler } = setUp();
    fake.answers.set('POST /rest/v1/rpc/export_mark_ready', markReady503);
    fake.answers.set('POST /rest/v1/rpc/export_mark_failed', closeRefused);
    fake.answers.set('POST /rest/v1/rpc/get_data_export', read);
    const response = await handler(post());
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { code: 'upstream_error' });
    assert.equal(fake.stored.size, 1, 'the file stays');
    assert.equal(logs[0], 'export-my-data: POST 502 ready_unknown');
  }
});

Deno.test('a lost ready answer that the read shows over: the file goes', async () => {
  for (const status of ['failed', 'expired']) {
    const { fake, handler } = setUp();
    fake.answers.set('POST /rest/v1/rpc/export_mark_ready', markReady503);
    fake.answers.set('POST /rest/v1/rpc/export_mark_failed', closeRefused);
    fake.answers.set(
      'POST /rest/v1/rpc/get_data_export',
      readyRow(status, '2026-12-16T18:30:00+00:00'),
    );
    assert.deepEqual(await (await handler(post())).json(), { export_id: EXPORT, status: 'failed' });
    assert.equal(fake.stored.size, 0, status);
  }
});

Deno.test('a ready read with no expiry is not a ready export', async () => {
  const { fake, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/export_mark_ready', markReady503);
  fake.answers.set('POST /rest/v1/rpc/export_mark_failed', closeRefused);
  fake.answers.set('POST /rest/v1/rpc/get_data_export', () =>
    json(200, { export: { export_id: EXPORT, status: 'ready' }, next_allowed_at: null }),
  );
  assert.equal((await handler(post())).status, 502);
  assert.equal(fake.stored.size, 1);
});

Deno.test('the recovery read asks for this export, as the member', async () => {
  const { fake, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/export_mark_ready', markReady503);
  fake.answers.set('POST /rest/v1/rpc/export_mark_failed', closeRefused);
  fake.answers.set(
    'POST /rest/v1/rpc/get_data_export',
    readyRow('ready', '2026-12-16T18:30:00+00:00'),
  );
  await handler(post());
  const read = fake.calls.find((c) => c.path.endsWith('/get_data_export'));
  assert.deepEqual(read?.body, { p_export_id: EXPORT });
  assert.equal(read?.authorization, `Bearer ${TOKEN}`);
  assert.equal(read?.apikey, PUBLIC_KEY);
});

Deno.test('a file already gone (404) counts as removed', async () => {
  const { fake, logs, handler } = setUp();
  fake.answers.set('POST /rest/v1/rpc/export_mark_ready', closeRefused);
  fake.answers.set(`DELETE /storage/v1/object/exports/${PATH}`, () =>
    json(404, { message: 'gone' }),
  );
  await handler(post());
  assert.equal(logs[0], 'export-my-data: POST 200 ready_refused');
});

Deno.test(
  'Storage says a missing file with HTTP 400 and statusCode 404: it counts as removed',
  async () => {
    const { fake, logs, handler } = setUp();
    fake.answers.set(`POST /storage/v1/object/exports/${PATH}`, () =>
      json(500, { message: 'boom' }),
    );
    fake.answers.set(`DELETE /storage/v1/object/exports/${PATH}`, () =>
      json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' }),
    );
    await handler(post());
    assert.equal(logs[0], 'export-my-data: POST 200 upload_failed');
    assert.equal(fake.calls.filter((c) => c.method === 'DELETE').length, 1);
  },
);

Deno.test('any other HTTP 400 on the delete still logs the file as left', async () => {
  const { fake, logs, handler } = setUp();
  fake.answers.set(`POST /storage/v1/object/exports/${PATH}`, () => json(500, { message: 'boom' }));
  fake.answers.set(`DELETE /storage/v1/object/exports/${PATH}`, () =>
    json(400, { statusCode: '400', message: 'bad' }),
  );
  await handler(post());
  assert.equal(logs[0], 'export-my-data: POST 200 upload_failed_file_left');
});
