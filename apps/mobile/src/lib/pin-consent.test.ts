// The caller's location_pin consent (08 §6): withdrawn is never read as allowed, and a failed read is unknown.
import { listMyConsents, type Consent } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import { getForegroundPermissionsAsync, getLastKnownPositionAsync } from 'expo-location';
import { readHomePosition } from '../features/home/home-position';
import { notePinConsent, readPinConsent, usePinWithdrawn } from './pin-consent';

jest.mock('@cousj/api-client', () => ({ listMyConsents: jest.fn() }));
jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
}));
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

// A read that started before a withdrawal must not undo it when its answer arrives late.
describe('a late answer', () => {
  const held = () => {
    let release: (state: Consent['state']) => void = () => undefined;
    list.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = (state) =>
            resolve({ data: [{ purpose: 'location_pin', state } as Consent], error: null });
        }),
    );
    return (state: Consent['state']) => release(state);
  };

  it('does not undo a withdrawal noted after the read started', async () => {
    notePinConsent('allowed');
    const { result } = await renderHook(() => usePinWithdrawn());
    const release = held();
    const read = readPinConsent();
    await act(() => notePinConsent('withdrawn'));
    await act(() => Promise.resolve(release('granted')));
    expect(await read).toBe('withdrawn');
    expect(result.current).toBe(true);
  });

  it('does not undo what a newer read found', async () => {
    notePinConsent('allowed');
    const { result } = await renderHook(() => usePinWithdrawn());
    const release = held();
    const older = readPinConsent();
    answers('withdrawn');
    await act(async () => {
      await readPinConsent();
    });
    await act(() => Promise.resolve(release('granted')));
    expect(await older).toBe('withdrawn');
    expect(result.current).toBe(true);
  });

  it('gives Home no position when the withdrawal came while it was reading', async () => {
    notePinConsent('allowed');
    jest.mocked(getForegroundPermissionsAsync).mockResolvedValue({ granted: true } as never);
    jest.mocked(getLastKnownPositionAsync).mockResolvedValue(null);
    const release = held();
    const home = readHomePosition();
    notePinConsent('withdrawn');
    release('granted');
    expect(await home).toEqual({ granted: false, last: null });
    expect(getLastKnownPositionAsync).not.toHaveBeenCalled();
  });
});
