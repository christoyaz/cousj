import { describe, expect, it, vi } from 'vitest';
import { getMyHomePoint, setMyHomePoint } from './home-point.ts';

const signal = new AbortController().signal;
const client = (data: unknown) => {
  const rpc = vi.fn(() => ({
    abortSignal: () => Promise.resolve({ data, error: null, status: 200 }),
  }));
  return { rpc };
};

describe('the home point calls', () => {
  it('reads the caller’s own point', async () => {
    const fake = client({ home: { lat: 33.98, lng: 35.62 } });
    const answer = await getMyHomePoint(fake, signal);
    expect(fake.rpc).toHaveBeenCalledWith('get_my_home_point');
    expect(answer.data).toEqual({ home: { lat: 33.98, lng: 35.62 } });
  });

  it('sends a point, and two nulls to remove it', async () => {
    const fake = client({ home: null });
    await setMyHomePoint(fake, { lat: 33.98, lng: 35.62 }, signal);
    expect(fake.rpc).toHaveBeenCalledWith('set_my_home_point', { p_lat: 33.98, p_lng: 35.62 });
    await setMyHomePoint(fake, null, signal);
    expect(fake.rpc).toHaveBeenCalledWith('set_my_home_point', { p_lat: null, p_lng: null });
  });

  it('keeps nothing from a malformed answer', async () => {
    const answer = await getMyHomePoint(client({ home: 'x' }), signal);
    expect(answer.data).toBeNull();
    expect(answer.error?.code).toBe('unknown');
  });
});
