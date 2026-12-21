// B32's driver invite (03 §4.5 create_invite; 05 M28 Writes, S0-109): createInvite sends the trip, the pin, the
// invite quote's id, the late-risk answer and the caller's key, and nothing else (no note, no price), under the
// caller's abort signal, and settles the answer with the parser of @cousj/schemas. Fictitious ids only.
import { describe, expect, it } from 'vitest';
import { createInvite, type InviteClient } from '../index.ts';

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const PIN = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const QUOTE = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const SEND_ID = '4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a';
const REQUEST = '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e';

function rpcClient(answer: Answer) {
  const sent: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: InviteClient = {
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
const input = {
  tripId: TRIP,
  passengerRequestId: PIN,
  routeQuoteId: QUOTE,
  ackLateRisk: false,
  clientRequestId: SEND_ID,
};
const created = {
  request_id: REQUEST,
  expires_at: '2026-12-21T04:30:00+00:00',
  price_seen_minor: null,
};

describe('createInvite', () => {
  it('sends the trip, the pin, the quote, the late-risk answer and the key, and nothing else', async () => {
    const { client, sent } = rpcClient(ok(created));
    const signal = new AbortController().signal;
    const result = await createInvite(client, { ...input, ackLateRisk: true }, signal);
    expect(sent).toEqual([
      {
        name: 'create_invite',
        args: {
          p_trip_id: TRIP,
          p_passenger_request_id: PIN,
          p_route_quote_id: QUOTE,
          p_ack_late_risk: true,
          p_client_request_id: SEND_ID,
        },
        signal,
      },
    ]);
    expect(result).toEqual({
      data: { requestId: REQUEST, expiresAt: '2026-12-21T04:30:00+00:00', priceSeenMinor: null },
      error: null,
    });
  });

  it('reads a malformed answer as unknown, never as an invite', async () => {
    const { client } = rpcClient(ok({ request_id: 'nope' }));
    const result = await createInvite(client, input, new AbortController().signal);
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('unknown');
  });
});
