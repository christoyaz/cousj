// getContestWindow (03 §3.12): the member setting `contest.window`, in minutes (24 h by default, 3 min in the demo).
// One table read under the caller's signal, the value parsed here: a whole number of minutes of at least 1, nothing else.
import { describe, expect, it } from 'vitest';
import { createClient, getContestWindow, type Database } from '../index.ts';

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function realClient(fetch: Fetch) {
  return createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch },
  });
}
const serve =
  (body: unknown, urls: string[] = []): Fetch =>
  (request) => {
    urls.push(request instanceof Request ? request.url : request.toString());
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  };
const unknownError = { code: 'unknown', params: {}, hint: null };

describe('getContestWindow', () => {
  it('reads the one row of the setting and gives its minutes', async () => {
    const urls: string[] = [];
    expect(
      await getContestWindow(
        realClient(serve([{ value: 1440 }], urls)),
        new AbortController().signal,
      ),
    ).toEqual({ data: 1440, error: null });
    expect(
      await getContestWindow(realClient(serve([{ value: 3 }])), new AbortController().signal),
    ).toEqual({ data: 3, error: null });
    const url = new URL(urls[0] ?? '');
    expect(url.pathname).toBe('/rest/v1/app_settings');
    expect(url.searchParams.get('select')).toBe('value');
    expect(url.searchParams.get('key')).toBe('eq.contest.window');
  });

  it.each([
    ['no row', []],
    ['two rows', [{ value: 3 }, { value: 4 }]],
    ['a text', [{ value: '3' }]],
    ['a fraction', [{ value: 2.5 }]],
    ['zero', [{ value: 0 }]],
    ['a negative', [{ value: -5 }]],
    ['no value', [{}]],
    ['not a list', { value: 3 }],
  ])('is unknown on %s', async (_name, body) => {
    expect(await getContestWindow(realClient(serve(body)), new AbortController().signal)).toEqual({
      data: null,
      error: unknownError,
    });
  });

  it('is timeout once the caller aborts', async () => {
    const controller = new AbortController();
    controller.abort();
    const aborted: Fetch = () =>
      Promise.reject(new DOMException('This operation was aborted', 'AbortError'));
    expect(await getContestWindow(realClient(aborted), controller.signal)).toEqual({
      data: null,
      error: { code: 'timeout', params: {}, hint: null, status: 0 },
    });
  });
});
