// B32's driver pin search (03 §4.4; 05 M28): searchPassengerRequests sends the trip id and nothing else, under the
// caller's abort signal, and settles the answer with the parser of @cousj/schemas. Fictitious personas only.
import { describe, expect, it } from 'vitest';
import { searchPassengerRequests, type PassengerPinsClient } from '../index.ts';

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const PIN = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';

function rpcClient(answer: Answer) {
  const sent: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: PassengerPinsClient = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        sent.push({ name, args, signal });
        return answer();
      },
    }),
  };
  return { client, sent };
}

const ok =
  (data: unknown): Answer =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });
const refused =
  (code: string, status: number): Answer =>
  () =>
    Promise.resolve({
      data: null,
      error: { code: `PT${String(status)}`, message: code, details: '{}', hint: null },
      status,
    });

const row = (over: Record<string, unknown> = {}) => ({
  passenger_request_id: PIN,
  passenger: { first_name: 'Maya', last_name: 'Khoury', verified: true },
  area: { centre: { lat: 33.9, lng: 35.5 }, radius_m: 500, locality: 'Jal el Dib' },
  time_kind: 'arrive_by',
  needed_at: '2026-12-21T05:45:00+00:00',
  note: null,
  est_detour_s: 240,
  time_delta_s: 0,
  invited: true,
  ...over,
});

describe('searchPassengerRequests', () => {
  it('sends only the trip id and returns the rows, an invited one included', async () => {
    const { client, sent } = rpcClient(ok([row()]));
    const signal = new AbortController().signal;
    const result = await searchPassengerRequests(client, TRIP, signal);
    expect(sent).toEqual([
      { name: 'search_passenger_requests', args: { p_trip_id: TRIP }, signal },
    ]);
    expect(result.error).toBeNull();
    expect(result.data?.[0]).toMatchObject({ id: PIN, invited: true });
  });

  it('reads an empty list as no passengers, not as a fault', async () => {
    const { client } = rpcClient(ok([]));
    expect(await searchPassengerRequests(client, TRIP, new AbortController().signal)).toEqual({
      data: [],
      error: null,
    });
  });

  it("keeps the server errors (a trip that is not the caller's is not_found, the limits rate_limited)", async () => {
    for (const [code, status] of [
      ['not_found', 404],
      ['rate_limited', 429],
      ['invalid_state', 409],
    ] as const) {
      const { client } = rpcClient(refused(code, status));
      const result = await searchPassengerRequests(client, TRIP, new AbortController().signal);
      expect(result.data).toBeNull();
      expect(result.error?.code).toBe(code);
    }
  });

  it('is a malformed answer for a list the parser refuses', async () => {
    const { client } = rpcClient(ok([row({ invited: 'yes' })]));
    const result = await searchPassengerRequests(client, TRIP, new AbortController().signal);
    expect(result).toEqual({ data: null, error: { code: 'unknown', params: {}, hint: null } });
  });
});
