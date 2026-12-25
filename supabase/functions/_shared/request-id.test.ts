// The request id of an Edge Function's answer (design 08 §15.6, ASVS 16.5.1, PT-ERR-01): every answer carries it in
// `x-request-id`, an error answer also in its JSON body as `request_id`, and an uncaught fault is a generic 500 that
// holds the id and nothing of the fault. B50. Fictitious values only.
import assert from 'node:assert/strict';
import { requestIdOf, withRequestId } from './request-id.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const GIVEN = '5b0c1a2e-3d4f-4a6b-8c9d-0e1f2a3b4c5d';

function request(headers: Record<string, string> = {}): Request {
  return new Request('http://fn.test/x', { method: 'POST', headers });
}

Deno.test('takes the id the proxy gave when it is a UUID, else makes a new one', () => {
  assert.equal(requestIdOf(new Headers({ 'x-request-id': GIVEN })), GIVEN);
  assert.equal(requestIdOf(new Headers({ 'x-request-id': GIVEN.toUpperCase() })), GIVEN);
  for (const bad of [
    `x${GIVEN}`,
    `${GIVEN}, ${GIVEN}`,
    '',
    'abc',
    `${GIVEN}x`,
    '../../etc/passwd',
    GIVEN.slice(1),
    '1'.repeat(300),
  ]) {
    const made = requestIdOf(new Headers({ 'x-request-id': bad }));
    assert.match(made, UUID, `a made id replaces ${JSON.stringify(bad.slice(0, 20))}`);
    assert.notEqual(made, bad);
  }
  assert.match(requestIdOf(new Headers()), UUID);
  assert.notEqual(requestIdOf(new Headers()), requestIdOf(new Headers()));
});

Deno.test('a success keeps its body and gets the header only', async () => {
  const wrapped = withRequestId('f', () => Response.json({ ok: true }, { status: 200 }));
  const response = await wrapped(request({ 'x-request-id': GIVEN }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-request-id'), GIVEN);
  assert.deepEqual(await response.json(), { ok: true });
});

Deno.test('an error answer gets the id in its body, its own keys kept', async () => {
  const wrapped = withRequestId('f', () =>
    Response.json(
      { code: 'PT409', message: 'invalid_state', hint: 'errors.invalid_state' },
      { status: 409 },
    ),
  );
  const response = await wrapped(request({ 'x-request-id': GIVEN }));
  assert.equal(response.status, 409);
  assert.equal(response.headers.get('x-request-id'), GIVEN);
  assert.deepEqual(await response.json(), {
    code: 'PT409',
    message: 'invalid_state',
    hint: 'errors.invalid_state',
    request_id: GIVEN,
  });
});

Deno.test(
  'an error with no JSON body, or a body that is not an object, is left as it is, with the header',
  async () => {
    const wrapped = withRequestId('f', (req) =>
      new URL(req.url).searchParams.has('arr')
        ? Response.json(['x'], { status: 500 })
        : new Response('gateway page', { status: 502, headers: { 'content-type': 'text/plain' } }),
    );
    const text = await wrapped(request());
    assert.equal(text.status, 502);
    assert.match(text.headers.get('x-request-id') ?? '', UUID);
    assert.equal(await text.text(), 'gateway page');
    const arr = await wrapped(new Request('http://fn.test/x?arr=1', { method: 'POST' }));
    assert.deepEqual(await arr.json(), ['x']);
    assert.match(arr.headers.get('x-request-id') ?? '', UUID);
  },
);

Deno.test(
  'an empty server error gets the code `internal`, any other answer keeps its keys',
  async () => {
    const bodies: Record<string, [number, unknown]> = {
      empty500: [500, {}],
      empty503: [503, {}],
      named500: [500, { code: 'internal' }],
      message500: [500, { message: 'upstream' }],
      error503: [503, { error: 'not_configured' }],
      health503: [503, { ok: false, version: 'v', checks: { db: false } }],
      empty400: [400, {}],
      empty401: [401, {}],
    };
    const wrapped = withRequestId('f', (req) => {
      const [status, body] = bodies[new URL(req.url).searchParams.get('k') ?? ''] ?? [500, {}];
      return Response.json(body, { status });
    });
    const answer = async (key: string): Promise<Record<string, unknown>> =>
      (await (
        await wrapped(new Request(`http://fn.test/x?k=${key}`, { method: 'POST' }))
      ).json()) as Record<string, unknown>;
    const without = (body: Record<string, unknown>): Record<string, unknown> => {
      const { request_id: id, ...rest } = body;
      assert.match(String(id), UUID);
      return rest;
    };
    assert.deepEqual(without(await answer('empty500')), { code: 'internal' });
    assert.deepEqual(without(await answer('empty503')), { code: 'internal' });
    assert.deepEqual(without(await answer('named500')), { code: 'internal' });
    assert.deepEqual(without(await answer('message500')), { message: 'upstream' });
    assert.deepEqual(without(await answer('error503')), { error: 'not_configured' });
    assert.deepEqual(without(await answer('health503')), {
      ok: false,
      version: 'v',
      checks: { db: false },
    });
    assert.deepEqual(without(await answer('empty400')), {});
    assert.deepEqual(without(await answer('empty401')), {});
  },
);

Deno.test(
  'a body the function sent with a request_id of its own is not trusted: the server id wins',
  async () => {
    const wrapped = withRequestId('f', () =>
      Response.json({ message: 'x', request_id: 'planted' }, { status: 400 }),
    );
    const body = (await (await wrapped(request({ 'x-request-id': GIVEN }))).json()) as {
      request_id: string;
    };
    assert.equal(body.request_id, GIVEN);
  },
);

Deno.test(
  'a thrown fault is a generic 500 with the id and nothing of the fault, logged by id only',
  async () => {
    const lines: string[] = [];
    const wrapped = withRequestId(
      'trip-quote',
      () => {
        throw new Error(
          'select * from secret_table: 33.97123,35.60987 maya.khoury@net.demo.usj.test',
        );
      },
      { log: (line) => lines.push(line) },
    );
    const response = await wrapped(request({ 'x-request-id': GIVEN }));
    assert.equal(response.status, 500);
    assert.equal(response.headers.get('x-request-id'), GIVEN);
    const text = await response.text();
    assert.deepEqual(JSON.parse(text), { code: 'PT500', message: 'internal', request_id: GIVEN });
    assert.ok(!/secret_table|33\.97|maya/.test(text));
    assert.equal(lines.length, 1);
    assert.deepEqual(JSON.parse(lines[0]!), {
      fn: 'trip-quote',
      request_id: GIVEN,
      status: 500,
      error: 'internal',
    });
    assert.ok(!/secret_table|33\.97|maya/.test(lines[0]!));
  },
);

Deno.test('a failure is logged with its id and status, a success is not logged here', async () => {
  const lines: string[] = [];
  const wrapped = withRequestId(
    'eta-live',
    (req) =>
      new URL(req.url).searchParams.has('bad')
        ? Response.json({}, { status: 403 })
        : Response.json({}),
    { log: (line) => lines.push(line) },
  );
  await wrapped(request({ 'x-request-id': GIVEN }));
  assert.deepEqual(lines, []);
  await wrapped(
    new Request('http://fn.test/x?bad=1', { method: 'POST', headers: { 'x-request-id': GIVEN } }),
  );
  assert.deepEqual(
    lines.map((l) => JSON.parse(l)),
    [{ fn: 'eta-live', request_id: GIVEN, status: 403 }],
  );
});

Deno.test('the handler sees the request unchanged, body included', async () => {
  const wrapped = withRequestId('f', async (req) => Response.json({ echo: await req.text() }));
  const response = await wrapped(
    new Request('http://fn.test/x', { method: 'POST', body: 'hello' }),
  );
  assert.deepEqual(await response.json(), { echo: 'hello' });
});

Deno.test(
  'an answer that cannot be stamped is the generic 500 too, and nothing of the fault leaks',
  async () => {
    const lines: string[] = [];
    const seen: string[] = [];
    const real = {
      error: console.error,
      log: console.log,
      warn: console.warn,
      info: console.info,
      debug: console.debug,
    };
    console.error = (...args: unknown[]) => seen.push(args.map(String).join(' '));
    console.log = (...args: unknown[]) => seen.push(args.map(String).join(' '));
    console.warn = (...args: unknown[]) => seen.push(args.map(String).join(' '));
    console.info = (...args: unknown[]) => seen.push(args.map(String).join(' '));
    console.debug = (...args: unknown[]) => seen.push(args.map(String).join(' '));
    try {
      const used = Response.json({ message: 'x' }, { status: 400 });
      await used.text();
      const failing = new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new Error('SECRET stream text'));
          },
        }),
        { status: 500, headers: { 'content-type': 'application/json' } },
      );
      for (const bad of [used, failing, Response.error()]) {
        const wrapped = withRequestId('f', () => bad, { log: (line) => lines.push(line) });
        const response = await wrapped(request({ 'x-request-id': GIVEN }));
        assert.equal(response.status, 500);
        assert.equal(response.headers.get('x-request-id'), GIVEN);
        assert.deepEqual(await response.json(), {
          code: 'PT500',
          message: 'internal',
          request_id: GIVEN,
        });
      }
    } finally {
      console.error = real.error;
      console.log = real.log;
      console.warn = real.warn;
      console.info = real.info;
      console.debug = real.debug;
    }
    assert.equal(lines.length, 3);
    assert.ok(lines.every((l) => !l.includes('SECRET')));
    assert.deepEqual(seen, [], 'nothing is written to the console but the injected log');
  },
);

Deno.test('a thrown fault writes nothing to the console but the injected log', async () => {
  const seen: string[] = [];
  const real = {
    error: console.error,
    log: console.log,
    warn: console.warn,
    info: console.info,
    debug: console.debug,
  };
  console.error = (...args: unknown[]) => seen.push(args.map(String).join(' '));
  console.log = (...args: unknown[]) => seen.push(args.map(String).join(' '));
  console.warn = (...args: unknown[]) => seen.push(args.map(String).join(' '));
  console.info = (...args: unknown[]) => seen.push(args.map(String).join(' '));
  console.debug = (...args: unknown[]) => seen.push(args.map(String).join(' '));
  try {
    const wrapped = withRequestId(
      'f',
      () => {
        throw new Error('SECRET fault text');
      },
      { log: () => undefined },
    );
    await wrapped(request());
  } finally {
    console.error = real.error;
    console.log = real.log;
    console.warn = real.warn;
    console.info = real.info;
    console.debug = real.debug;
  }
  assert.deepEqual(seen, []);
});

Deno.test(
  'a body that is not text, or is large, goes out as the bytes it was, with a true length',
  async () => {
    const binary = new Uint8Array([0xff, 0xfe, 0x00, 0x01]);
    const wrapped = withRequestId(
      'f',
      () =>
        new Response(binary, {
          status: 500,
          headers: { 'content-type': 'application/json', 'content-length': '4' },
        }),
    );
    const out = await wrapped(request());
    assert.deepEqual(new Uint8Array(await out.arrayBuffer()), binary);
    const contentLength = out.headers.get('content-length');
    assert.ok(
      contentLength === null || contentLength === String(binary.length),
      'the length is dropped or true',
    );
    const big = JSON.stringify({ message: 'x', pad: 'a'.repeat(20_000) });
    const large = withRequestId('f', () =>
      Response.json(JSON.parse(big), {
        status: 400,
        headers: { 'content-length': String(big.length) },
      }),
    );
    const answer = await large(request({ 'x-request-id': GIVEN }));
    const text = await answer.text();
    assert.equal(text.length, big.length, 'a body over 16 KB is not rewritten');
    assert.ok(!text.includes('request_id'));
    assert.equal(answer.headers.get('x-request-id'), GIVEN);
    const small = withRequestId('f', () =>
      Response.json({ message: 'x' }, { status: 400, headers: { 'content-length': '15' } }),
    );
    const rewritten = await small(request({ 'x-request-id': GIVEN }));
    const body = await rewritten.text();
    assert.ok(body.includes('request_id'));
    const length = rewritten.headers.get('content-length');
    assert.ok(length === null || length === String(new TextEncoder().encode(body).length));
  },
);
