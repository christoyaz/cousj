// M24's write (05 M24 Writes; 03 §3.3 PR-1; B32 part 2): create_passenger_request for the search M22 asked, with
// the point, its label, the Beirut day and time, the note (trimmed; empty sends none) and one key per ask: kept after
// a refusal while the same thing is asked again, new for an edited note or after a success. The call itself is
// tested in @cousj/api-client and replaced here.
import type { CreatePassengerRequestInput, RpcResult } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import type { FindSearch } from '../session';
import { usePostRequest } from '../usePostRequest';

const PIN = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const CAMPUS_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

let mockKeys = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => 'client' }));

type Created = { id: string; expiresAt: string };
const mockCreate = jest.fn<
  Promise<RpcResult<Created>>,
  [unknown, CreatePassengerRequestInput, AbortSignal]
>();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  createPassengerRequest: (
    client: unknown,
    input: CreatePassengerRequestInput,
    signal: AbortSignal,
  ) => mockCreate(client, input, signal),
}));

const SEARCH: FindSearch = {
  query: {
    direction: 'to_campus',
    campusId: CAMPUS_ID,
    pin: { lat: 33.96512, lng: 35.61234 },
    localDate: '2026-12-28',
    localTime: '07:55',
  },
  campus: { shortName: 'CST Mar Roukoz', code: 'CST' },
  place: { label: 'Jal el Dib, main road', lat: 33.96512, lng: 35.61234 },
};
const created: RpcResult<Created> = {
  data: { id: PIN, expiresAt: '2026-12-28T05:45:00+00:00' },
  error: null,
};
const refusal = (code: string, params: Record<string, unknown> = {}): RpcResult<Created> =>
  ({ data: null, error: { code, params } }) as RpcResult<Created>;

const setup = () => renderHook(() => usePostRequest(SEARCH));
type Hook = ReturnType<typeof setup> extends Promise<infer R> ? R : never;
const post = async (result: Hook['result'], note = '') => {
  let answer: Awaited<ReturnType<Hook['result']['current']['post']>> = null;
  await act(async () => {
    answer = await result.current.post(note);
  });
  return answer;
};

beforeEach(() => {
  mockKeys = 0;
  mockCreate.mockReset();
});

describe('usePostRequest', () => {
  it('sends the searched point, its label, the Beirut day and time, the trimmed note and a key', async () => {
    mockCreate.mockResolvedValue(created);
    const { result } = await setup();
    const answer = await post(result, '  By the pharmacy.  ');
    expect(mockCreate).toHaveBeenCalledWith(
      'client',
      {
        direction: 'to_campus',
        campusId: CAMPUS_ID,
        pin: { lat: 33.96512, lng: 35.61234 },
        pinLabel: 'Jal el Dib, main road',
        localDate: '2026-12-28',
        localTime: '07:55',
        note: 'By the pharmacy.',
        clientRequestId: '00000001-0000-4000-8000-000000000000',
      },
      expect.any(AbortSignal),
    );
    expect(answer).toEqual({ ok: true, id: PIN, expiresAt: '2026-12-28T05:45:00+00:00' });
    expect(result.current.submitting).toBe(false);
  });

  it('sends no note when it is empty or only spaces', async () => {
    mockCreate.mockResolvedValue(created);
    const { result } = await setup();
    await post(result, '   ');
    expect(Object.keys(mockCreate.mock.calls[0]?.[1] ?? {})).not.toContain('note');
  });

  it('keeps the key for the same ask after a refusal, and starts a new one after an edit or a success', async () => {
    mockCreate.mockResolvedValueOnce(refusal('rate_limited'));
    mockCreate.mockResolvedValueOnce(refusal('too_late'));
    mockCreate.mockResolvedValueOnce(created);
    mockCreate.mockResolvedValueOnce(created);
    const { result } = await setup();
    await post(result, 'one');
    await post(result, 'one'); // the same ask again: the same key
    await post(result, 'two'); // an edited note: a new key (the server would refuse the old one)
    await post(result, 'two'); // after a success: a new key
    const keys = mockCreate.mock.calls.map((call) => call[1].clientRequestId);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[1]);
    expect(keys[3]).not.toBe(keys[2]);
  });

  it("returns the server's refusal with its values, and unknown when the call throws", async () => {
    mockCreate.mockResolvedValueOnce(
      refusal('rate_limited', { limit: 'pin.max_open_per_passenger', max: 3 }),
    );
    mockCreate.mockRejectedValueOnce(new Error('boom'));
    const { result } = await setup();
    expect(await post(result)).toEqual({
      ok: false,
      error: { code: 'rate_limited', params: { limit: 'pin.max_open_per_passenger', max: 3 } },
    });
    expect(await post(result)).toEqual({ ok: false, error: { code: 'unknown', params: {} } });
  });

  it('sends nothing for a second tap while one post runs', async () => {
    let finish: (answer: RpcResult<Created>) => void = () => undefined;
    mockCreate.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const { result } = await setup();
    let first: Promise<unknown> = Promise.resolve();
    let second: unknown = 'unset';
    await act(async () => {
      first = result.current.post('');
      second = await result.current.post('');
    });
    expect(second).toBeNull();
    expect(mockCreate).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish(created);
      await first;
    });
  });
});
