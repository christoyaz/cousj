// The photo's calls (05 M45): save uploads the chosen part and discards the cached files whatever happens;
// remove calls remove_avatar; the link is kept until a minute before it ends and dropped after a change.
import { act, renderHook } from '@testing-library/react-native';
import { forgetPhotoLinks, usePhotoLink, usePhotoWrites } from '../queries';

const mockUpload = jest.fn();
const mockRemove = jest.fn();
const mockLink = jest.fn();
jest.mock('@cousj/api-client', () => ({
  uploadPhoto: (...args: unknown[]) => mockUpload(...args) as unknown,
  removePhoto: (...args: unknown[]) => mockRemove(...args) as unknown,
  getPhotoLink: (...args: unknown[]) => mockLink(...args) as unknown,
}));
let mockListener: ((event: string) => void) | null = null;
const mockClient = {
  auth: {
    onAuthStateChange: (callback: (event: string) => void) => {
      mockListener = callback;
    },
  },
};
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => mockClient }));

const mockPick = jest.fn();
jest.mock('../pick', () => ({ pickPhoto: () => mockPick() as unknown }));

const ok = { data: true, error: null };
const part = { name: 'avatar.jpg' };
const discard = jest.fn();
const ME = { memberId: 'me' };
const later = () => new Date(Date.now() + 600_000).toISOString();

beforeEach(() => {
  jest.clearAllMocks();
  forgetPhotoLinks();
  mockPick.mockResolvedValue({ part, discard });
  mockUpload.mockResolvedValue(ok);
  mockRemove.mockResolvedValue(ok);
  mockLink.mockImplementation(() =>
    Promise.resolve({
      data: { url: 'https://x.test/1', expiresAt: later(), cacheKey: 'a' },
      error: null,
    }),
  );
});

it('uploads the chosen picture, then discards the cached files', async () => {
  const { result } = await renderHook(() => usePhotoWrites());
  let outcome: unknown;
  await act(async () => {
    outcome = await result.current.choose();
  });
  expect(outcome).toBe('saved');
  expect(mockUpload).toHaveBeenCalledWith(mockClient, part, expect.anything());
  expect(discard).toHaveBeenCalled();
});

it('sends nothing when the member cancels', async () => {
  mockPick.mockResolvedValue(null);
  const { result } = await renderHook(() => usePhotoWrites());
  let outcome: unknown;
  await act(async () => {
    outcome = await result.current.choose();
  });
  expect(outcome).toBe('cancelled');
  expect(mockUpload).not.toHaveBeenCalled();
});

it('keeps the server’s refusal and still discards the files', async () => {
  mockUpload.mockResolvedValue({ data: null, error: { code: 'rate_limited', params: {} } });
  const { result } = await renderHook(() => usePhotoWrites());
  let outcome: unknown;
  await act(async () => {
    outcome = await result.current.choose();
  });
  expect(outcome).toBe('failed');
  expect(result.current.error?.code).toBe('rate_limited');
  expect(discard).toHaveBeenCalled();
});

it('is an error when the picture cannot be prepared', async () => {
  mockPick.mockRejectedValue(new Error('no'));
  const { result } = await renderHook(() => usePhotoWrites());
  await act(async () => {
    await result.current.choose();
  });
  expect(result.current.error?.code).toBe('unknown');
});

it('removes the photo', async () => {
  const { result } = await renderHook(() => usePhotoWrites());
  let outcome: unknown;
  await act(async () => {
    outcome = await result.current.remove();
  });
  expect(outcome).toBe('removed');
  expect(mockRemove).toHaveBeenCalled();
});

it('reads a link once while it lasts, and again after a change', async () => {
  const first = await renderHook(() => usePhotoLink(ME));
  expect(first.result.current).toBe('https://x.test/1');
  const second = await renderHook(() => usePhotoLink(ME));
  expect(second.result.current).toBe('https://x.test/1');
  expect(mockLink).toHaveBeenCalledTimes(1);
  await act(() => {
    forgetPhotoLinks();
    return Promise.resolve();
  });
  expect(mockLink.mock.calls.length).toBeGreaterThan(1);
});

it('asks nothing for a member with no photo', async () => {
  const { result } = await renderHook(() => usePhotoLink(null));
  expect(result.current).toBeNull();
  expect(mockLink).not.toHaveBeenCalled();
});

it('drops the kept links at sign-out, and only then', async () => {
  await renderHook(() => usePhotoLink(ME));
  await act(() => Promise.resolve());
  mockLink.mockClear();
  await act(() => {
    mockListener?.('TOKEN_REFRESHED');
    return Promise.resolve();
  });
  expect(mockLink).not.toHaveBeenCalled();
  await act(() => {
    mockListener?.('SIGNED_OUT');
    return Promise.resolve();
  });
  expect(mockLink).toHaveBeenCalledTimes(1);
});

it('does not keep a link that arrives after a sign-out', async () => {
  let answer: (value: unknown) => void = () => {};
  mockLink.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
  const first = await renderHook(() => usePhotoLink(ME));
  await act(() => Promise.resolve());
  // From here on the server refuses, as it does for a caller who may not see the photo.
  mockLink.mockImplementation(() => Promise.resolve({ data: null, error: { code: 'not_found' } }));
  await act(() => {
    answer({ data: { url: 'https://x.test/old', expiresAt: later(), cacheKey: 'a' }, error: null });
    forgetPhotoLinks();
    return Promise.resolve();
  });
  await first.unmount();
  const next = await renderHook(() => usePhotoLink(ME));
  await act(() => Promise.resolve());
  expect(next.result.current).toBeNull();
});
