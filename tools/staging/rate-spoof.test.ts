import { createServer, type IncomingMessage, type Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { authLimitOf, spoofedRun } from './rate-spoof.ts';

let server: Server | undefined;
afterEach(async () => {
  await new Promise((done) => {
    if (server === undefined) done(undefined);
    else server.close(done);
  });
  server = undefined;
});

/** A limiter of `limit` requests per bucket, the bucket chosen as `bucketOf` says. */
async function limiter(limit: number, bucketOf: (request: IncomingMessage) => string) {
  const counts = new Map<string, number>();
  const seen: IncomingMessage['headers'][] = [];
  server = createServer((request, response) => {
    seen.push(request.headers);
    const bucket = bucketOf(request);
    const count = (counts.get(bucket) ?? 0) + 1;
    counts.set(bucket, count);
    response.statusCode = count > limit ? 429 : 401;
    response.end();
  });
  await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return { api: `http://127.0.0.1:${String(port)}`, seen };
}

describe('PT-RATE-05: a spoofed forwarding header opens no new bucket', () => {
  it('passes when the bucket is the peer, whatever the headers say', async () => {
    const { api, seen } = await limiter(30, (request) => request.socket.remoteAddress ?? '');
    const result = await spoofedRun({ api, limit: 30 });
    expect(result).toEqual({
      ok: true,
      sent: 40,
      firstRefused: 31,
      reason: '',
      note: '',
      statuses: { '401': 30, '429': 10 },
    });
    // Each request claimed another address, in both headers.
    expect(new Set(seen.map((h) => h['x-forwarded-for'])).size).toBe(40);
    expect(new Set(seen.map((h) => h['sb-forwarded-for'])).size).toBe(40);
  });

  it.each(['x-forwarded-for', 'sb-forwarded-for'])(
    'fails when the bucket follows a client-written %s',
    async (header) => {
      const { api } = await limiter(30, (request) => String(request.headers[header]));
      const result = await spoofedRun({ api, limit: 30 });
      expect(result.ok).toBe(false);
      expect(result.reason).toMatch(/never refused/);
    },
  );

  it.each([
    ['x-forwarded-for', 2],
    ['x-forwarded-for', 3],
    ['sb-forwarded-for', 2],
    ['sb-forwarded-for', 3],
  ])('fails when the bucket is a masked prefix of %s (%i octets)', async (header, octets) => {
    const { api } = await limiter(30, (request) =>
      String(request.headers[header]).split('.').slice(0, octets).join('.'),
    );
    const result = await spoofedRun({ api, limit: 30 });
    expect(result.ok).toBe(false);
  });

  it('says a slow run proves nothing, instead of blaming the limiter', async () => {
    const { api } = await limiter(1000, () => 'one');
    let clock = 0;
    const result = await spoofedRun({ api, limit: 30, now: () => (clock += 70_000) });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/too slow/);
  });

  it('calls a slow run slow, also when a late request got through', async () => {
    let n = 0;
    const { api } = await limiter(30, () => ((n += 1) === 35 ? 'fresh' : 'one'));
    let clock = 0;
    const result = await spoofedRun({ api, limit: 30, now: () => (clock += 70_000) });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/too slow/);
  });

  it('notes a refusal that came before the cap', async () => {
    const { api } = await limiter(5, () => 'one');
    const result = await spoofedRun({ api, limit: 30 });
    expect(result).toMatchObject({ ok: true, firstRefused: 6 });
    expect(result.note).toMatch(/before the cap/);
  });

  it('fails when a request after the first refusal gets through', async () => {
    let n = 0;
    const { api } = await limiter(1, () => ((n += 1) === 35 ? 'fresh' : 'one'));
    const result = await spoofedRun({ api, limit: 30 });
    expect(result.ok).toBe(false);
  });

  it('proves nothing, and says so, when the very first request is already refused', async () => {
    const { api } = await limiter(0, () => 'one');
    const result = await spoofedRun({ api, limit: 30 });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/already/);
  });

  it('names a second outgoing address as a possible cause when nothing is refused', async () => {
    // Two addresses share the 40 requests, so neither bucket reaches 30: seen on a cloud machine, 26 Dec 2026.
    let n = 0;
    const { api } = await limiter(30, () => ((n += 1) % 2 === 0 ? 'a' : 'b'));
    const result = await spoofedRun({ api, limit: 30 });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/more than one address/);
    expect(result.reason).toMatch(/read the host's log/);
    expect(result.statuses).toEqual({ '401': 40 });
  });

  it('refuses a host that is not ours before sending anything', async () => {
    await expect(spoofedRun({ api: 'https://api.example.com', limit: 30 })).rejects.toThrow(
      /refusing/,
    );
  });

  it.each([0, -1, 1.5, Number.NaN, 601])('refuses the limit %s', async (limit) => {
    await expect(spoofedRun({ api: 'http://127.0.0.1:1', limit })).rejects.toThrow(/limit/);
  });
});

describe('the limit the run expects', () => {
  it('is staging’s own EDGE_RATE_AUTH_PER_MIN', () => {
    expect(authLimitOf('A=1\nEDGE_RATE_AUTH_PER_MIN=30\n')).toBe(30);
    expect(() => authLimitOf('EDGE_RATE_AUTH_PER_MIN=\n')).toThrow(/limit/);
  });
});
