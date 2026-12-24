// The member's home point (02 S0-124b), offered as a pickup or a start: named as M17 names a point, never "Home",
// since the name goes to the server and to other members. Fictitious places.
import { getMyHomePoint, quotePin, setMyHomePoint } from '@cousj/api-client';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useHomePlace, useMyHomePoint } from '../home-point';

jest.mock('@cousj/api-client', () => ({
  getMyHomePoint: jest.fn(),
  setMyHomePoint: jest.fn(),
  quotePin: jest.fn(),
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const home = { lat: 33.98, lng: 35.62 };
const ok = (data: unknown) => Promise.resolve({ data, error: null });
const failed = () => Promise.resolve({ data: null, error: { code: 'network' } });
const campus = '5b000000-0000-4000-8000-000000000001';

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getMyHomePoint).mockImplementation(() => ok({ home }) as never);
  jest
    .mocked(quotePin)
    .mockImplementation(
      () => ok({ label: 'Kaslik', snapped: { lat: 33.981, lng: 35.621 } }) as never,
    );
});

describe('useHomePlace', () => {
  it('offers the home point under the area’s own label', async () => {
    const { result } = await renderHook(() => useHomePlace(campus, 'to_campus', 'pickup'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current).toEqual({
      status: 'ready',
      place: { label: 'Kaslik', lat: 33.981, lng: 35.621 },
    });
  });

  // The notice says "your pickup or start" (05 M44: pickup and departure points): never the other end.
  it('offers nothing for a ride from campus, and names no point', async () => {
    const { result } = await renderHook(() => useHomePlace(campus, 'from_campus', 'dropoff'));
    await waitFor(() => expect(getMyHomePoint).toHaveBeenCalled());
    expect(result.current).toEqual({ status: 'none' });
    expect(quotePin).not.toHaveBeenCalled();
  });

  it('waits for a campus', async () => {
    const { result } = await renderHook(() => useHomePlace(null, 'to_campus', 'pickup'));
    await waitFor(() => expect(getMyHomePoint).toHaveBeenCalled());
    expect(result.current).toEqual({ status: 'loading' });
    expect(quotePin).not.toHaveBeenCalled();
  });

  it.each([
    [
      'there is no home point',
      () => jest.mocked(getMyHomePoint).mockImplementation(() => ok({ home: null }) as never),
    ],
    [
      'it cannot be read',
      () => jest.mocked(getMyHomePoint).mockImplementation(() => failed() as never),
    ],
    [
      'its area cannot be checked',
      () => jest.mocked(quotePin).mockImplementation(() => failed() as never),
    ],
  ])('offers nothing when %s', async (_, arrange) => {
    arrange();
    const { result } = await renderHook(() => useHomePlace(campus, 'to_campus', 'pickup'));
    await waitFor(() => expect(result.current).toEqual({ status: 'none' }));
  });
});

describe('useMyHomePoint', () => {
  it('removes the point, and keeps it when the server does not take the change', async () => {
    jest.mocked(setMyHomePoint).mockImplementationOnce(() => failed() as never);
    jest.mocked(setMyHomePoint).mockImplementationOnce(() => ok({ home: null }) as never);
    const { result } = await renderHook(() => useMyHomePoint());
    await waitFor(() => expect(result.current.query).toEqual({ status: 'ready', home }));
    let taken = true;
    await act(async () => {
      taken = await result.current.save(null);
    });
    expect(taken).toBe(false);
    expect(result.current.query).toEqual({ status: 'ready', home });
    await act(async () => {
      taken = await result.current.save(null);
    });
    expect(taken).toBe(true);
    expect(result.current.query).toEqual({ status: 'ready', home: null });
  });
});
