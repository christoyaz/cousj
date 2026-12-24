// A feature flag, read from app_settings (design 03 §1.6; a member reads the member-visible rows under RLS): the
// value, off when there is no row, and a fault when the read fails.
import { describe, expect, it } from 'vitest';
import { createClient, getFeature, type Database } from '../index.ts';

const serve = (status: number, body: unknown, urls: string[] = []) =>
  createClient<Database>('http://localhost:54321', 'anon-test-key', {
    global: {
      fetch: (request: RequestInfo | URL) => {
        urls.push(request instanceof Request ? request.url : request.toString());
        return Promise.resolve(
          new Response(JSON.stringify(body), {
            status,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      },
    },
  });

const signal = () => new AbortController().signal;

describe('getFeature', () => {
  it("reads the flag's value, and only that", async () => {
    const urls: string[] = [];
    expect(await getFeature(serve(200, [{ value: true }], urls), 'offline_card', signal())).toEqual(
      {
        data: true,
        error: null,
      },
    );
    const url = new URL(urls[0] ?? '');
    expect(url.pathname).toBe('/rest/v1/app_settings');
    expect(url.searchParams.get('select')).toBe('value');
    expect(url.searchParams.get('key')).toBe('eq.features.offline_card');
  });

  it('is off with no row, and for any value but true', async () => {
    for (const rows of [[], [{ value: false }], [{ value: 'true' }]]) {
      expect((await getFeature(serve(200, rows), 'offline_card', signal())).data).toBe(false);
    }
  });

  it('is a fault, not off, when the read fails', async () => {
    const answer = await getFeature(serve(500, { message: 'x' }), 'offline_card', signal());
    expect(answer.data).toBeNull();
    expect(answer.error).not.toBeNull();
  });
});
