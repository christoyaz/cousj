// B94's read: one search_places call under the caller's abort signal; the answer is parsed with @cousj/schemas, a
// server error comes back parsed and a malformed answer is the `unknown` error. Fictitious places.
import { describe, expect, it } from 'vitest';
import { searchPlaces, type PlaceSearchClient } from '../index.ts';

const row = {
  id: 'b9400000-0000-4000-8000-000000000001',
  name: 'Zeb Quarry',
  kind: 'locality',
  locality: 'Zeb Hills',
  district: 'Metn',
  point: { lat: 33.9, lng: 35.6 },
};

function rpcClient(reply: { data: unknown; error: unknown; status: number }) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: PlaceSearchClient = {
    rpc: (name, args) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push({ name, args, signal });
        return Promise.resolve(reply);
      },
    }),
  };
  return { client, calls };
}

const signal = () => new AbortController().signal;

describe('searchPlaces', () => {
  it('sends the words once, with the signal, and says which rows are areas', async () => {
    const { client, calls } = rpcClient({ data: [row], error: null, status: 200 });
    const abort = signal();
    expect((await searchPlaces(client, 'zeb', abort)).data?.[0]).toMatchObject({
      name: 'Zeb Quarry',
      area: true,
    });
    expect(calls).toEqual([{ name: 'search_places', args: { p_query: 'zeb' }, signal: abort }]);
  });

  it('a server error comes back parsed', async () => {
    const error = {
      code: 'PT429',
      message: 'rate_limited',
      details: null,
      hint: 'errors.rate_limited',
    };
    const { client } = rpcClient({ data: null, error, status: 429 });
    const result = await searchPlaces(client, 'zeb', signal());
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('rate_limited');
  });

  it('a malformed answer is the unknown error', async () => {
    const { client } = rpcClient({ data: [{ ...row, name: '' }], error: null, status: 200 });
    expect((await searchPlaces(client, 'zeb', signal())).error?.code).toBe('unknown');
  });
});
