// get-media-url (review-log X1-9; B58): the database decides with the caller's token; only then is one object signed,
// for 10 minutes. Fictitious ids.
import assert from 'node:assert/strict';
import { mediaUrlHandler } from './media-url.ts';

const MEMBER = '5b000000-0000-4000-8000-000000000001';
const TRIP = 'a2800000-0000-4000-8000-000000000001';
const PATH = `${MEMBER}/0a000000-0000-4000-8000-000000000001.jpg`;
const TOKEN = 'aaa.bbb.ccc';

async function run(
  init: {
    body?: unknown;
    token?: string | null;
    method?: string;
    found?: Response;
    signed?: Response;
  } = {},
) {
  const calls: { path: string; headers: Headers; body: string }[] = [];
  const lines: string[] = [];
  const handler = mediaUrlHandler({
    config: {
      supabaseUrl: 'http://kong.test:8000',
      publicKey: 'pub',
      serverKey: 'sb_secret_test',
      publicApiUrl: 'https://api.test',
    },
    now: () => new Date('2026-12-24T12:00:00Z'),
    log: (line) => lines.push(line),
    fetch: async (input, requestInit) => {
      const request = new Request(input, requestInit);
      const { pathname } = new URL(request.url);
      calls.push({ path: pathname, headers: request.headers, body: await request.text() });
      if (pathname.startsWith('/rest/v1/rpc/')) return init.found ?? Response.json(PATH);
      return init.signed ?? Response.json({ signedURL: `/object/sign/avatars/${PATH}?token=abc` });
    },
  });
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (init.token !== null) headers.authorization = `Bearer ${init.token ?? TOKEN}`;
  const method = init.method ?? 'POST';
  const body = init.body ?? { kind: 'avatar', member_id: MEMBER, trip_id: TRIP };
  const response = await handler(
    new Request('http://fn.test/get-media-url', {
      method,
      headers,
      ...(method !== 'POST'
        ? {}
        : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    }),
  );
  const text = await response.text();
  const answer = (text === '' ? {} : JSON.parse(text)) as { code?: string };
  return { status: response.status, headers: response.headers, answer, calls, lines };
}

Deno.test('a link for 10 minutes, only after the database said yes to this caller', async () => {
  const { status, answer, calls, lines } = await run();
  assert.equal(status, 200);
  assert.deepEqual(answer, {
    url: `https://api.test/storage/v1/object/sign/avatars/${PATH}?token=abc`,
    expires_at: '2026-12-24T12:10:00.000Z',
    cache_key: PATH,
  });
  assert.equal(calls[0]?.headers.get('authorization'), `Bearer ${TOKEN}`);
  assert.equal(calls[0]?.headers.get('apikey'), 'pub');
  assert.deepEqual(JSON.parse(calls[0]?.body ?? ''), { p_member_id: MEMBER, p_trip_id: TRIP });
  assert.equal(calls[1]?.path, `/storage/v1/object/sign/avatars/${PATH}`);
  assert.deepEqual(JSON.parse(calls[1]?.body ?? ''), { expiresIn: 600 });
  assert.deepEqual(lines, ['get-media-url: 200']);
});

Deno.test('the database says no: nothing is signed, and its code is passed on', async () => {
  const found = Response.json({ message: 'not_found', details: '{}' }, { status: 404 });
  const { status, answer, calls } = await run({ found });
  assert.equal(status, 404);
  assert.equal(answer.code, 'not_found');
  assert.equal(calls.length, 1);
});

Deno.test('no name from the database is not_found, and nothing is signed', async () => {
  const { status, answer, calls } = await run({ found: Response.json(null) });
  assert.equal(status, 404);
  assert.equal(answer.code, 'not_found');
  assert.equal(calls.length, 1);
});

Deno.test('a bad request or no token: no call at all', async () => {
  const bad: unknown[] = [
    'not json',
    '"text"',
    { kind: 'export', member_id: MEMBER },
    { kind: 'avatar', member_id: '../x' },
    { kind: 'avatar', member_id: MEMBER, trip_id: 'x' },
    { kind: 'avatar', member_id: 'x'.repeat(2000) },
  ];
  for (const body of bad) {
    const { status, calls } = await run({ body });
    assert.equal(status, 400, JSON.stringify(body));
    assert.equal(calls.length, 0);
  }
  assert.equal((await run({ token: null })).status, 401);
  assert.equal((await run({ method: 'GET' })).status, 405);
});

Deno.test(
  'a signing answer for another object, or none, is an error and no id is logged',
  async () => {
    for (const signed of [
      Response.json({ signedURL: '/object/sign/avatars/other.jpg?token=abc' }),
      new Response('{}', { status: 500 }),
    ]) {
      const { status, lines } = await run({ signed });
      assert.equal(status, 502);
      assert.ok(lines.every((line) => !line.includes(MEMBER)));
    }
  },
);

Deno.test('no redirect is followed with a key or a token', async () => {
  const redirects: (RequestRedirect | undefined)[] = [];
  const handler = mediaUrlHandler({
    config: {
      supabaseUrl: 'http://kong.test:8000',
      publicKey: 'pub',
      serverKey: 'sb_secret_test',
      publicApiUrl: 'https://api.test',
    },
    log: () => {},
    fetch: (input, init) => {
      redirects.push((init as { redirect?: RequestRedirect }).redirect);
      const { pathname } = new URL(input instanceof Request ? input.url : input);
      return Promise.resolve(
        pathname === '/rest/v1/rpc/get_photo_path'
          ? Response.json(PATH)
          : Response.json({ signedURL: `/object/sign/avatars/${PATH}?token=abc` }),
      );
    },
  });
  const response = await handler(
    new Request('http://fn.test/get-media-url', {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ kind: 'avatar', member_id: MEMBER }),
    }),
  );
  await response.body?.cancel();
  assert.deepEqual(redirects, ['error', 'error']);
});

Deno.test(
  'a key the function does not take is refused by name, and nothing is called',
  async () => {
    const { status, answer, calls } = await run({
      body: { kind: 'avatar', member_id: MEMBER, user_id: MEMBER },
    });
    assert.equal(status, 400);
    assert.deepEqual((answer as { detail?: unknown }).detail, {
      field: 'user_id',
      rule: 'unknown_key',
    });
    assert.equal(calls.length, 0);
  },
);

async function configured(publicApiUrl: string | undefined, found?: Response) {
  const paths: string[] = [];
  const handler = mediaUrlHandler({
    config: {
      supabaseUrl: 'http://kong.test:8000',
      publicKey: 'pub',
      serverKey: 'sb_secret_test',
      publicApiUrl,
    },
    log: () => {},
    fetch: (input) => {
      paths.push(new URL(input instanceof Request ? input.url : input).pathname);
      return Promise.resolve(found?.clone() ?? Response.json(PATH));
    },
  });
  const response = await handler(
    new Request('http://fn.test/get-media-url', {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ kind: 'avatar', member_id: MEMBER }),
    }),
  );
  await response.body?.cancel();
  return { status: response.status, paths };
}

Deno.test('the database judges the token even where no public address is set', async () => {
  const refused = new Response('{}', { status: 401 });
  assert.equal((await configured(undefined, refused)).status, 401);
  const unset = await configured(undefined);
  assert.equal(unset.status, 500);
  assert.deepEqual(unset.paths, ['/rest/v1/rpc/get_photo_path']);
});

Deno.test('a plain http public address signs nothing outside a local run', async () => {
  const { status, paths } = await configured('http://api.test');
  assert.equal(status, 500);
  assert.equal(paths.length, 1);
});

Deno.test(
  "a report photo: the staff read with the caller's token decides, then the same signing",
  async () => {
    const report = 'a3900000-0000-4000-8000-000000000001';
    const { status, calls } = await run({ body: { kind: 'report_photo', report_id: report } });
    assert.equal(status, 200);
    assert.equal(calls[0]?.path, '/rest/v1/rpc/admin_get_report_photo');
    assert.deepEqual(JSON.parse(calls[0]?.body ?? ''), { p_report_id: report });
    assert.equal(calls[0]?.headers.get('authorization'), `Bearer ${TOKEN}`);
  },
);

Deno.test('a report photo takes a report id and nothing else', async () => {
  for (const body of [
    { kind: 'report_photo' },
    { kind: 'report_photo', report_id: 'x' },
    { kind: 'report_photo', report_id: TRIP, member_id: MEMBER },
    { kind: 'avatar', member_id: MEMBER, report_id: TRIP },
  ]) {
    const { status, calls } = await run({ body });
    assert.equal(status, 400);
    assert.equal(calls.length, 0);
  }
});

Deno.test('the console’s preflight is answered with no call at all', async () => {
  const { status, headers, calls } = await run({ method: 'OPTIONS', token: null });
  assert.equal(status, 204);
  assert.equal(headers.get('access-control-allow-origin'), '*');
  assert.equal(headers.get('access-control-allow-methods'), 'POST, OPTIONS');
  const allowed = (headers.get('access-control-allow-headers') ?? '').split(', ');
  for (const name of ['authorization', 'apikey', 'content-type', 'x-client-info']) {
    assert.ok(allowed.includes(name), name);
  }
  assert.equal(headers.get('access-control-allow-credentials'), null);
  assert.equal(calls.length, 0);
});

Deno.test('a browser can read every answer, a refusal too', async () => {
  for (const init of [{}, { token: null }, { found: Response.json(null) }]) {
    const { headers } = await run(init);
    assert.equal(headers.get('access-control-allow-origin'), '*');
  }
});

Deno.test(
  'the trip alone: the database is asked for its driver, with no member named',
  async () => {
    const { status, calls } = await run({ body: { kind: 'avatar', trip_id: TRIP } });
    assert.equal(status, 200);
    assert.deepEqual(JSON.parse(calls[0]?.body ?? ''), { p_member_id: null, p_trip_id: TRIP });
  },
);

Deno.test('neither a member nor a trip: no call at all', async () => {
  const { status, calls } = await run({ body: { kind: 'avatar' } });
  assert.equal(status, 400);
  assert.equal(calls.length, 0);
});
