// The helpers of the two stateful PT-INJ files, with the local stack faked: what they send, and above all that
// attackGroup fails on a server error, on a leak, on a string that never reaches its parameter and on a schema change.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAYLOADS, SQL_PAYLOADS } from '../pentest/lib/inj.ts';

const rpc = vi.fn<(name: string, body: Record<string, unknown>, token: string) => Response>();
const psql = vi.fn<(sql: string) => string>();
const signIn = vi.fn((username: string) => Promise.resolve({ jwt: `jwt-${username}` }));
vi.mock('../pentest/lib/session.ts', () => ({
  API: 'http://127.0.0.1:54321',
  KEY: 'test-key',
  FUNCTIONS: 'http://127.0.0.1:54321/functions/v1',
  rpc: (...args: Parameters<typeof rpc>) => Promise.resolve(rpc(...args)),
  psql: (sql: string) => psql(sql),
  signIn: (username: string) => signIn(username),
}));

const lib = await import('../pentest/lib/inj-state.ts');

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const web = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
vi.stubGlobal('fetch', web);

beforeEach(() => {
  vi.clearAllMocks();
  lib.tokens.clear();
  psql.mockReturnValue('1');
  rpc.mockImplementation((name) =>
    reply(
      200,
      name === 'list_conversations'
        ? [{ id: 'chat-1', trip: { id: lib.T1.id } }]
        : { dispute_id: 'dispute-1' },
    ),
  );
});

/** RFC 4648 base32 (no padding), to write the RFC's key from its published ASCII form. */
const base32 = (ascii: string): string => {
  const bits = Array.from(Buffer.from(ascii), (b) => b.toString(2).padStart(8, '0')).join('');
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  return (bits.match(/.{5}/g) ?? []).map((five) => letters[parseInt(five, 2)]).join('');
};

describe('the sign-in', () => {
  it('computes the code of RFC 6238, appendix B', () => {
    vi.useFakeTimers({ now: 59_000 });
    expect(lib.totp(base32('12345678901234567890'))).toBe('287082');
    vi.useRealTimers();
  });

  it('keeps a member token and gives the staff member a second factor', async () => {
    web
      .mockResolvedValueOnce(reply(200, { id: 'f1', totp: { secret: 'A'.repeat(16) } }))
      .mockResolvedValueOnce(reply(200, { id: 'c1' }))
      .mockResolvedValueOnce(reply(200, { access_token: 'aal2-token' }));
    expect(await lib.tokenFor('maya.khoury')).toBe('jwt-maya.khoury');
    expect(await lib.tokenFor('maya.khoury')).toBe('jwt-maya.khoury');
    expect(await lib.tokenFor(lib.STAFF)).toBe('aal2-token');
    expect(signIn).toHaveBeenCalledTimes(2);
    expect(web).toHaveBeenCalledTimes(3);
  });

  it('fails when the second factor is refused', async () => {
    web.mockResolvedValueOnce(reply(422, {}));
    await expect(lib.auth('factors', 't', {})).rejects.toThrow('factors: 422');
  });
});

describe('the set-up calls', () => {
  it('quote a trip and send the attacker token', async () => {
    web.mockResolvedValueOnce(reply(200, { quote_id: 'q1' }));
    expect(await lib.quote('maya.khoury', {})).toBe('q1');
    expect(web.mock.calls[0]?.[1].headers).toMatchObject({
      authorization: 'Bearer jwt-maya.khoury',
    });
  });

  it('make fresh ids, and read one row', () => {
    expect(lib.event().p_client_event_id).not.toBe(lib.event().p_client_event_id);
    expect(lib.request().p_client_request_id).toHaveLength(36);
    expect(lib.bookingOf('t1', 'maya.khoury')).toBe('1');
    expect(() => lib.trip('NOPE')).toThrow('no trip NOPE');
    expect(lib.passengerRequest(lib.T1)).toMatchObject({ p_campus_id: '1', p_local_time: '08:00' });
  });

  it('seed the layer of the file that runs', async () => {
    const seed = vi.fn();
    lib.useLayer({ seed } as never);
    lib.tokens.set('maya.khoury', 'old');
    await lib.started();
    expect(seed).toHaveBeenCalledOnce();
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(['start_trip']);
    expect(await lib.disputed()).toBe('dispute-1');
  });

  it('report a member, or a message of theirs', async () => {
    lib.tokens.set(lib.STAFF, 'aal2-token');
    expect(await lib.reported('member')).toEqual({ report: '1', message: 0 });
    psql.mockReturnValue('7');
    expect(await lib.reported('message')).toEqual({ report: '7', message: 7 });
    expect(rpc.mock.calls.map(([name]) => name)).toContain('send_message');
  });
});

describe('attackGroup', () => {
  /** The answer that names the parameter, as a validation refusal does. */
  const refused = () => reply(400, { details: '{"field": "note"}' });
  const attack = (more: object = {}) => ({
    target: 'do_thing.p_note',
    as: 'maya.khoury',
    args: () => ({ p_note: 'valid' }),
    ...more,
  });
  const run = (setUp = () => [attack()]) => lib.attackGroup(setUp, new Set(), '1');

  it('sends every string to the parameter and records it as attacked', async () => {
    rpc.mockImplementation(refused);
    const attacked = new Set<string>();
    await lib.attackGroup(() => [attack()], attacked, '1');
    expect([...attacked]).toEqual(['do_thing.p_note']);
    expect(rpc.mock.calls.map(([, body]) => body['p_note'])).toEqual(Object.values(PAYLOADS));
  });

  it('wraps the string, and accepts another name or a lookup refusal', async () => {
    rpc.mockImplementation(() => reply(400, { details: '{"field": "inner"}' }));
    await run(() => [attack({ put: (s: string) => ({ inner: s }), named: ['inner'] })]);
    expect(rpc.mock.calls[0]?.[1]['p_note']).toHaveProperty('inner');
    rpc.mockImplementation(() => reply(404, { message: 'not_found' }));
    await run(() => [attack({ reaches: /not_found/ })]);
  });

  it('sets up again after a success that used the state up', async () => {
    const setUp = vi.fn(() => [attack({ uses: true })]);
    await run(setUp);
    expect(rpc.mock.calls.length).toBeLessThan(Object.keys(PAYLOADS).length);
    expect(rpc.mock.calls.length).toBeGreaterThanOrEqual(SQL_PAYLOADS.length);
    expect(setUp).toHaveBeenCalledTimes(rpc.mock.calls.length + 1);
  });

  it.each([
    ['a server error', () => reply(500, { details: '{"field": "note"}' })],
    ['a leak', () => reply(400, { details: '{"field": "note"}', hint: 'syntax error at or near' })],
    ['a string that never reaches the parameter', () => reply(400, { message: 'other' })],
  ])('fails on %s', async (_, answer) => {
    rpc.mockImplementation(answer);
    await expect(run()).rejects.toThrow();
  });

  it('fails when the schema changed', async () => {
    rpc.mockImplementation(refused);
    psql.mockReturnValue('2');
    await expect(run()).rejects.toThrow();
  });
});
