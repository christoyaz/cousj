// M41's write as a hook (B38; 05 M41, 03 §3.12): useOpenContest sends open_contest with the booking, the subject, the
// reason code, the note (trimmed, null when empty) and one key per contest asked. A retry of the same contest after
// an error sends the same key; an edited reason starts a new one; a success starts a new key.
import { act, renderHook } from '@testing-library/react-native';
import { useOpenContest } from '../useOpenContest';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown> };
const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer> = () => Promise.reject(new Error('unset'));
let mockKeys = 0;

jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: () => {
        const call = { name, args };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
  }),
}));

const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const DISPUTE = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const opened: Answer = {
  data: { dispute_id: DISPUTE, booking_id: BOOKING, status: 'disputed' },
  error: null,
  status: 200,
};
const refused = (code: string, status: number): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: '{}' },
  status,
});
const input = {
  bookingId: BOOKING,
  subject: 'passenger_no_show',
  reasonCode: 'i_was_there',
} as const;

beforeEach(() => {
  mockCalls.length = 0;
  mockKeys = 0;
});

describe('useOpenContest', () => {
  it('sends the contest with the note trimmed and a key, and answers ok', async () => {
    mockRespond = () => Promise.resolve(opened);
    const { result } = await renderHook(() => useOpenContest());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.open({ ...input, note: '  I waited  ' });
    });
    expect(outcome).toEqual({ ok: true });
    expect(mockCalls).toEqual([
      {
        name: 'open_contest',
        args: {
          p_booking_id: BOOKING,
          p_subject: 'passenger_no_show',
          p_reason_code: 'i_was_there',
          p_note: 'I waited',
          p_client_request_id: '00000001-0000-4000-8000-000000000000',
        },
      },
    ]);
  });

  it('sends no note when it is empty, and keeps one key across a refused try and its retry', async () => {
    mockRespond = () => Promise.resolve(refused('too_late', 409));
    const { result } = await renderHook(() => useOpenContest());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.open({ ...input, note: ' ' });
    });
    expect(outcome).toMatchObject({ ok: false, error: { code: 'too_late' } });
    mockRespond = () => Promise.resolve(opened);
    await act(async () => {
      outcome = await result.current.open({ ...input, note: '' });
    });
    expect(outcome).toEqual({ ok: true });
    expect(mockCalls.map((c) => [c.args['p_note'], c.args['p_client_request_id']])).toEqual([
      [null, '00000001-0000-4000-8000-000000000000'],
      [null, '00000001-0000-4000-8000-000000000000'],
    ]);
  });

  it('starts a new key when the reason changes, and answers unknown when the call throws', async () => {
    mockRespond = () => Promise.reject(new Error('network'));
    const { result } = await renderHook(() => useOpenContest());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.open({ ...input, note: '' });
    });
    expect(outcome).toMatchObject({ ok: false, error: { code: 'unknown' } });
    await act(async () => {
      await result.current.open({ ...input, reasonCode: 'other', note: '' });
    });
    expect(mockCalls.map((c) => c.args['p_client_request_id'])).toEqual([
      '00000001-0000-4000-8000-000000000000',
      '00000002-0000-4000-8000-000000000000',
    ]);
  });
});
