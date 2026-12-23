// The caller's location_pin consent (08 §6): withdrawn is never read as allowed, and a failed read is unknown.
import { listMyConsents, type Consent } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import { notePinConsent, readPinConsent, usePinWithdrawn } from './pin-consent';

jest.mock('@cousj/api-client', () => ({ listMyConsents: jest.fn() }));
jest.mock('./supabase', () => ({ getSupabase: () => ({}) }));
const list = jest.mocked(listMyConsents);
const MALFORMED = { code: 'unknown' as const, params: {}, hint: null };

const answers = (state: Consent['state']) =>
  list.mockResolvedValue({
    data: [{ purpose: 'location_pin', state } as Consent],
    error: null,
  });

beforeEach(() => jest.clearAllMocks());

describe('readPinConsent', () => {
  it.each([
    ['granted', 'allowed'],
    ['none', 'allowed'],
    ['withdrawn', 'withdrawn'],
  ] as const)('reads a %s consent as %s', async (state, expected) => {
    answers(state);
    expect(await readPinConsent()).toBe(expected);
  });

  it('is unknown when the read is refused or throws', async () => {
    list.mockResolvedValue({ data: null, error: MALFORMED });
    expect(await readPinConsent()).toBe('unknown');
    list.mockRejectedValue(new Error('offline'));
    expect(await readPinConsent()).toBe('unknown');
  });
});

describe('usePinWithdrawn', () => {
  it('follows what was last read or noted, and a failed read changes nothing', async () => {
    notePinConsent('allowed');
    const { result } = await renderHook(() => usePinWithdrawn());
    expect(result.current).toBe(false);
    answers('withdrawn');
    await act(async () => {
      await readPinConsent();
    });
    expect(result.current).toBe(true);
    list.mockRejectedValue(new Error('offline'));
    await act(async () => {
      await readPinConsent();
    });
    expect(result.current).toBe(true);
    await act(() => notePinConsent('allowed'));
    expect(result.current).toBe(false);
  });
});
