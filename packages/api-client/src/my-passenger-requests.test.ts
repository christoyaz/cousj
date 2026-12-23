// B32's passenger pin, the owner's calls (05 M13 Sent, M24): post, list and remove. Each sends only what the server
// needs under the caller's abort signal and settles the answer with the parsers of @cousj/schemas. Fictitious data.
import { describe, expect, it } from 'vitest';
import {
  cancelPassengerRequest,
  createPassengerRequest,
  listMyPassengerRequests,
  type CreatePassengerRequestInput,
  type MyPassengerRequestsClient,
} from '../index.ts';

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

const PIN = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const CAMPUS = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const KEY = '00000000-0000-4000-8000-0000000000a1';

function rpcClient(answer: Answer) {
  const sent: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        sent.push({ name, args, signal });
        return answer();
      },
    }),
  } as unknown as MyPassengerRequestsClient;
  return { client, sent };
}

const ok =
  (data: unknown): Answer =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });
const refused =
  (code: string, status: number, details = '{}'): Answer =>
  () =>
    Promise.resolve({
      data: null,
      error: { code: `PT${String(status)}`, message: code, details, hint: null },
      status,
    });

const input = (over: Partial<CreatePassengerRequestInput> = {}): CreatePassengerRequestInput => ({
  direction: 'to_campus',
  campusId: CAMPUS,
  pin: { lat: 33.9, lng: 35.5 },
  pinLabel: 'Jal el Dib',
  localDate: '2026-12-28',
  localTime: '07:55',
  note: 'I wait by the pharmacy.',
  clientRequestId: KEY,
  ...over,
});

describe('createPassengerRequest', () => {
  it('sends the pin, the day, the time, the note and the key, and nothing else', async () => {
    const { client, sent } = rpcClient(
      ok({ passenger_request_id: PIN, expires_at: '2026-12-28T05:55:00+00:00' }),
    );
    const signal = new AbortController().signal;
    const result = await createPassengerRequest(client, input(), signal);
    expect(result).toEqual({
      data: { id: PIN, expiresAt: '2026-12-28T05:55:00+00:00' },
      error: null,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.name).toBe('create_passenger_request');
    expect(sent[0]?.args).toEqual({
      p_direction: 'to_campus',
      p_campus_id: CAMPUS,
      p_pin_lat: 33.9,
      p_pin_lng: 35.5,
      p_pin_label: 'Jal el Dib',
      p_local_date: '2026-12-28',
      p_local_time: '07:55',
      p_note: 'I wait by the pharmacy.',
      p_client_request_id: KEY,
    });
    expect(sent[0]?.signal).toBe(signal);
  });

  it('leaves the note out when there is none or it is empty', async () => {
    const without: Partial<CreatePassengerRequestInput> = input();
    delete without.note;
    for (const body of [without as CreatePassengerRequestInput, input({ note: '' })]) {
      const { client, sent } = rpcClient(
        ok({ passenger_request_id: PIN, expires_at: '2026-12-28T05:55:00+00:00' }),
      );
      await createPassengerRequest(client, body, new AbortController().signal);
      expect(Object.keys(sent[0]?.args as object)).not.toContain('p_note');
    }
  });

  it('passes the server refusals on, with the limit that was hit', async () => {
    for (const [code, status] of [
      ['horizon_exceeded', 400],
      ['too_late', 409],
      ['booking_conflict', 409],
    ] as const) {
      const { client } = rpcClient(refused(code, status));
      const result = await createPassengerRequest(client, input(), new AbortController().signal);
      expect(result.data).toBeNull();
      expect(result.error?.code).toBe(code);
    }
    const { client } = rpcClient(
      refused('rate_limited', 429, '{"limit":"pin.max_open_per_passenger","max":3}'),
    );
    const result = await createPassengerRequest(client, input(), new AbortController().signal);
    expect(result.data).toBeNull();
    expect(result.error).toMatchObject({
      code: 'rate_limited',
      params: { limit: 'pin.max_open_per_passenger' },
    });
  });

  it('treats an answer that does not parse as malformed', async () => {
    const { client } = rpcClient(ok({ passenger_request_id: 'x' }));
    const result = await createPassengerRequest(client, input(), new AbortController().signal);
    expect(result).toEqual({ data: null, error: { code: 'unknown', params: {}, hint: null } });
  });
});

describe('listMyPassengerRequests', () => {
  it('asks with no arguments and parses the cards', async () => {
    const { client, sent } = rpcClient(
      ok([
        {
          id: PIN,
          status: 'open',
          direction: 'to_campus',
          time_kind: 'arrive_by',
          campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
          pin: { lat: 33.9, lng: 35.5 },
          pin_label: 'Jal el Dib',
          local_date: '2026-12-28',
          local_time: '07:55',
          needed_at: '2026-12-28T05:55:00+00:00',
          note: null,
          expires_at: '2026-12-28T05:45:00+00:00',
          created_at: '2026-12-23T09:00:00.123456+00:00',
        },
      ]),
    );
    const result = await listMyPassengerRequests(client, new AbortController().signal);
    expect(sent[0]).toEqual(
      expect.objectContaining({ name: 'list_my_passenger_requests', args: {} }),
    );
    expect(result.error).toBeNull();
    expect(result.data?.[0]).toEqual(expect.objectContaining({ id: PIN, pinLabel: 'Jal el Dib' }));
  });

  it('is not ok when the answer is malformed', async () => {
    const { client } = rpcClient(ok([{ id: PIN }]));
    expect(await listMyPassengerRequests(client, new AbortController().signal)).toEqual({
      data: null,
      error: { code: 'unknown', params: {}, hint: null },
    });
  });
});

describe('cancelPassengerRequest', () => {
  it('sends the pin id and reads the removed id', async () => {
    const { client, sent } = rpcClient(ok({ passenger_request_id: PIN, status: 'cancelled' }));
    const result = await cancelPassengerRequest(client, PIN, new AbortController().signal);
    expect(result).toEqual({ data: { id: PIN }, error: null });
    expect(sent[0]).toEqual(
      expect.objectContaining({
        name: 'cancel_passenger_request',
        args: { p_passenger_request_id: PIN },
      }),
    );
  });

  it('is not ok when the answer names another pin', async () => {
    const { client } = rpcClient(
      ok({ passenger_request_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', status: 'cancelled' }),
    );
    expect(await cancelPassengerRequest(client, PIN, new AbortController().signal)).toEqual({
      data: null,
      error: { code: 'unknown', params: {}, hint: null },
    });
  });

  it('passes not_found and invalid_state on', async () => {
    for (const [code, status] of [
      ['not_found', 404],
      ['invalid_state', 409],
    ] as const) {
      const { client } = rpcClient(refused(code, status));
      const result = await cancelPassengerRequest(client, PIN, new AbortController().signal);
      expect(result.data).toBeNull();
      expect(result.error?.code).toBe(code);
    }
  });
});
