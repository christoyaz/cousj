// The console's two contest reads (B42; 06 §9.4, §10; 09 §2.6): admin_list_disputes (a keyset page under a
// filter) and admin_get_dispute (one contest with its timeline). Each is one call under the caller's abort
// signal and settles as the other reads do: the server's parsed error, a fault on the way, or `unknown`.
import { describe, expect, it } from 'vitest';
import {
  adminGetDispute,
  adminListDisputes,
  adminResolveDispute,
  createClient,
  type Database,
  type DisputeGetClient,
  type DisputeListClient,
  type DisputeResolveClient,
} from '../index.ts';

const ID = '00000000-0000-4000-8000-0000000000d1';
const AT = '2026-12-17T08:00:00+00:00';
const row = {
  id: ID,
  subject: 'passenger_no_show',
  status: 'open',
  decision: null,
  opened_at: AT,
  window_ends_at: AT,
  overdue: false,
  opened_role: 'passenger',
  reason_code: null,
  contester: null,
  other_party: null,
  trip_id: '00000000-0000-4000-8000-0000000000c1',
  trip_date: AT,
};

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

function rpcClient(answer: Answer) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: DisputeListClient & DisputeGetClient = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push({ name, args, signal });
        return answer();
      },
    }),
  };
  return { client, calls };
}

const ok =
  (data: unknown): Answer =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });
const refused = (message: string, status: number): Answer => {
  return () =>
    Promise.resolve({
      data: null,
      error: { code: 'PT403', message, details: null, hint: `errors.${message}` },
      status,
    });
};

describe('adminListDisputes', () => {
  it('asks for the open queue by default, with the page size and no cursor', async () => {
    const { client, calls } = rpcClient(ok({ rows: [row], next_cursor: null }));
    const controller = new AbortController();
    const result = await adminListDisputes(
      client,
      { filter: { status: 'open' }, cursor: null, limit: 25 },
      controller.signal,
    );
    expect(result.data?.rows).toHaveLength(1);
    expect(calls).toEqual([
      {
        name: 'admin_list_disputes',
        args: { p_filter: { status: 'open' }, p_limit: 25 },
        signal: controller.signal,
      },
    ]);
  });

  it('sends only the filters that are set; every status is a JSON null, never an absent key', async () => {
    const { client, calls } = rpcClient(ok({ rows: [], next_cursor: null }));
    await adminListDisputes(
      client,
      {
        filter: { status: null, subject: 'conflicting_no_show', decision: 'void' },
        cursor: null,
        limit: 50,
      },
      new AbortController().signal,
    );
    expect(calls[0]?.args).toEqual({
      p_filter: { status: null, subject: 'conflicting_no_show', decision: 'void' },
      p_limit: 50,
    });
  });

  it("sends the table's cursor back as the server's object", async () => {
    const { client, calls } = rpcClient(ok({ rows: [], next_cursor: null }));
    const cursor = JSON.stringify({ opened_at: AT, id: ID });
    await adminListDisputes(
      client,
      { filter: { status: 'open' }, cursor, limit: 25 },
      new AbortController().signal,
    );
    expect(calls[0]?.args).toEqual({
      p_filter: { status: 'open' },
      p_cursor: { opened_at: AT, id: ID },
      p_limit: 25,
    });
  });

  it('refuses a cursor that is not one without calling the server', async () => {
    const { client, calls } = rpcClient(ok({ rows: [], next_cursor: null }));
    const result = await adminListDisputes(
      client,
      { filter: { status: 'open' }, cursor: 'garbage', limit: 25 },
      new AbortController().signal,
    );
    expect(result.error?.code).toBe('invalid_input');
    expect(calls).toEqual([]);
  });

  it("returns the server's forbidden and the unknown error on a malformed answer", async () => {
    const input = { filter: { status: 'open' }, cursor: null, limit: 25 } as const;
    const signal = new AbortController().signal;
    expect(
      (await adminListDisputes(rpcClient(refused('forbidden', 403)).client, input, signal)).error
        ?.code,
    ).toBe('forbidden');
    const bad = await adminListDisputes(rpcClient(ok({ rows: 'x' })).client, input, signal);
    expect(bad).toEqual({ data: null, error: { code: 'unknown', params: {}, hint: null } });
  });
});

describe('adminGetDispute', () => {
  it('calls admin_get_dispute with the id and returns not_found as the server says it', async () => {
    const { client, calls } = rpcClient(refused('not_found', 404));
    const controller = new AbortController();
    const result = await adminGetDispute(client, ID, controller.signal);
    expect(result.error?.code).toBe('not_found');
    expect(calls).toEqual([
      { name: 'admin_get_dispute', args: { p_dispute_id: ID }, signal: controller.signal },
    ]);
  });

  it('is the unknown error on a malformed answer, and keeps nothing the server sent', async () => {
    const { client } = rpcClient(ok({ id: ID, note: 'secret note' }));
    const result = await adminGetDispute(client, ID, new AbortController().signal);
    expect(result).toEqual({ data: null, error: { code: 'unknown', params: {}, hint: null } });
  });
});

describe('the typed client', () => {
  it('fits the two reads as they are (checked by tsc); the resolver is cast, see below', () => {
    const client = createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const lister: DisputeListClient = client;
    const getter: DisputeGetClient = client;
    // The generated type makes p_driver_amount_minor and p_user_message required and non-null; the RPC takes null
    // for both (no money in v1), so this one call is widened by a cast and nothing else is.
    const resolver = client as unknown as DisputeResolveClient;
    expect(lister).toBe(client);
    expect(getter).toBe(client);
    expect(resolver).toBe(client);
  });
});

describe('adminResolveDispute', () => {
  const input = {
    disputeId: ID,
    decision: 'void',
    bookingStatus: 'completed',
    marks: [{ event_id: 41, decision: 'void' as const }],
    reason: 'The driver left before the window ended.',
    userMessage: null,
    clientRequestId: '00000000-0000-4000-8000-0000000000f1',
  } as const;
  const decided = {
    id: ID,
    status: 'decided',
    decision: 'void',
    resolved_at: AT,
    booking_status: 'completed',
    marks: [{ event_id: 41, decision: 'void' }],
  };
  const resolveClient = (answer: Answer) => {
    const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
    const client: DisputeResolveClient = {
      rpc: (name: string, args?: unknown) => ({
        abortSignal: (signal: AbortSignal) => {
          calls.push({ name, args, signal });
          return answer();
        },
      }),
    };
    return { client, calls };
  };

  it('sends every argument of the RPC, with no amount (no money before X6) and the request id as given', async () => {
    const { client, calls } = resolveClient(ok(decided));
    const controller = new AbortController();
    const result = await adminResolveDispute(client, input, controller.signal);
    expect(result).toEqual({ data: decided, error: null });
    expect(calls).toEqual([
      {
        name: 'admin_resolve_dispute',
        args: {
          p_dispute_id: ID,
          p_decision: 'void',
          p_booking_status: 'completed',
          p_driver_amount_minor: null,
          p_marks: [{ event_id: 41, decision: 'void' }],
          p_reason: 'The driver left before the window ended.',
          p_user_message: null,
          p_client_request_id: '00000000-0000-4000-8000-0000000000f1',
        },
        signal: controller.signal,
      },
    ]);
  });

  it('sends a JSON null booking state for a trip-level late contest, which ends no booking', async () => {
    const { client, calls } = resolveClient(
      ok({ ...decided, decision: 'uphold', booking_status: null }),
    );
    const result = await adminResolveDispute(
      client,
      { ...input, decision: 'uphold', bookingStatus: null },
      new AbortController().signal,
    );
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ decision: 'uphold', booking_status: null });
    expect(calls[0]?.args).toMatchObject({ p_decision: 'uphold', p_booking_status: null });
  });

  it("sends the member's message when there is one", async () => {
    const { client, calls } = resolveClient(ok(decided));
    await adminResolveDispute(
      client,
      { ...input, userMessage: 'Thank you for telling us.' },
      new AbortController().signal,
    );
    expect((calls[0]?.args as { p_user_message: string }).p_user_message).toBe(
      'Thank you for telling us.',
    );
  });

  it("returns the server's refusal as its code, and the unknown error on a malformed answer", async () => {
    const signal = new AbortController().signal;
    for (const code of ['forbidden', 'invalid_state', 'self_action_forbidden']) {
      const result = await adminResolveDispute(
        resolveClient(refused(code, 403)).client,
        input,
        signal,
      );
      expect(result.error?.code).toBe(code);
    }
    const bad = await adminResolveDispute(
      resolveClient(ok({ status: 'open' })).client,
      input,
      signal,
    );
    expect(bad).toEqual({ data: null, error: { code: 'unknown', params: {}, hint: null } });
  });
});
