// The trip day's live refresh (B38 part 1d; 05 §8, D7): the screen joins trip:<id> while it is in view and reads
// the trip again on each trip.updated, each time the topic joins, and when it comes back into view.
// subscribeTrip itself is tested in @cousj/api-client; here it is replaced by one the test drives.
import { act, renderHook } from '@testing-library/react-native';
import { useEffect as mockUseEffect } from 'react';
import { useTripTopic } from '../useTripTopic';

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const OTHER = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';

type Handlers = {
  onUpdated: (u: unknown) => void;
  onRosterChanged: (r: unknown) => void;
  onStatus: (s: 'joined' | 'lost') => void;
};
const mockUnsubscribe = jest.fn();
const mockSubscribe = jest.fn<{ unsubscribe: () => void } | null, [unknown, string, Handlers]>();
let mockEffect: (() => void | (() => void)) | undefined;
let mockCleanup: (() => void) | undefined;

jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  subscribeTrip: (client: unknown, id: string, handlers: Handlers) =>
    mockSubscribe(client, id, handlers),
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => 'client' }));
// expo-router's useFocusEffect runs its effect when the screen is in view and again when the effect's identity
// changes while in view; the test drives the view by hand (focus, blur).
let mockFocused = false;
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    mockUseEffect(() => {
      const changed = mockEffect !== undefined && mockEffect !== effect;
      mockEffect = effect;
      if (changed && mockFocused) {
        mockCleanup?.();
        mockCleanup = effect() as (() => void) | undefined;
      }
    }, [effect]);
  },
}));

const focus = () => {
  mockFocused = true;
  mockCleanup = mockEffect?.() as (() => void) | undefined;
};
const blur = () => {
  mockFocused = false;
  mockCleanup?.();
  mockCleanup = undefined;
};
const handlers = () =>
  mockSubscribe.mock.calls[mockSubscribe.mock.calls.length - 1]?.[2] as Handlers;
const update = { tripId: TRIP, editSeq: 4, routeVersion: 1 };

beforeEach(() => {
  mockSubscribe.mockReset();
  mockUnsubscribe.mockReset();
  mockSubscribe.mockReturnValue({ unsubscribe: mockUnsubscribe });
  mockEffect = undefined;
  mockCleanup = undefined;
  mockFocused = false;
});

describe('useTripTopic', () => {
  it('joins trip:<id> while the screen is in view and leaves when it goes out of view', async () => {
    await renderHook(() => useTripTopic(TRIP, jest.fn()));
    expect(mockSubscribe).not.toHaveBeenCalled();
    await act(() => focus());
    expect(mockSubscribe).toHaveBeenCalledWith('client', TRIP, expect.any(Object));
    expect(mockUnsubscribe).not.toHaveBeenCalled();
    await act(() => blur());
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it('reads the trip again on each trip.updated', async () => {
    const onChanged = jest.fn();
    await renderHook(() => useTripTopic(TRIP, onChanged));
    await act(() => focus());
    await act(() => handlers().onUpdated(update));
    await act(() => handlers().onUpdated({ ...update, editSeq: 5 }));
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it('reads the trip again on each roster.changed, for a seat that came or went', async () => {
    const onChanged = jest.fn();
    await renderHook(() => useTripTopic(TRIP, onChanged));
    await act(() => focus());
    await act(() => handlers().onRosterChanged({ tripId: TRIP }));
    expect(onChanged).toHaveBeenCalledTimes(1);
    await act(() => blur());
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it('reads the trip again each time the topic joins: the first join and every join after a loss', async () => {
    const onChanged = jest.fn();
    await renderHook(() => useTripTopic(TRIP, onChanged));
    await act(() => focus());
    expect(onChanged).not.toHaveBeenCalled();
    await act(() => handlers().onStatus('joined'));
    expect(onChanged).toHaveBeenCalledTimes(1);
    await act(() => handlers().onStatus('lost'));
    expect(onChanged).toHaveBeenCalledTimes(1);
    await act(() => handlers().onStatus('joined'));
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it('reads the trip again when the screen comes back into view, not on its first view', async () => {
    const onChanged = jest.fn();
    await renderHook(() => useTripTopic(TRIP, onChanged));
    await act(() => focus());
    expect(onChanged).not.toHaveBeenCalled();
    await act(() => blur());
    await act(() => focus());
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledTimes(2);
  });

  it('calls the latest onChanged without joining again, and joins the new trip when the id changes', async () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = await renderHook(
      ({ id, cb }: { id: string; cb: () => void }) => useTripTopic(id, cb),
      { initialProps: { id: TRIP, cb: first } },
    );
    await act(() => focus());
    await rerender({ id: TRIP, cb: second });
    await act(() => handlers().onUpdated(update));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    await rerender({ id: OTHER, cb: second });
    await act(() => {
      blur();
      focus();
    });
    expect(mockSubscribe).toHaveBeenLastCalledWith('client', OTHER, expect.any(Object));
  });

  it('with join false it joins no topic, and still reads again when the screen comes back into view', async () => {
    const onChanged = jest.fn();
    await renderHook(() => useTripTopic(TRIP, onChanged, false));
    await act(() => focus());
    expect(mockSubscribe).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
    await act(() => blur());
    await act(() => focus());
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).not.toHaveBeenCalled();
  });

  it('joining later (the first read said who the member is) joins without a read of its own, then reads on the join', async () => {
    const onChanged = jest.fn();
    const { rerender } = await renderHook(
      ({ join }: { join: boolean }) => useTripTopic(TRIP, onChanged, join),
      { initialProps: { join: false } },
    );
    await act(() => focus());
    await rerender({ join: true });
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(onChanged).not.toHaveBeenCalled();
    await act(() => handlers().onStatus('joined'));
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('a new trip id read while the screen is in view makes no read of its own, whether or not it joins', async () => {
    const onChanged = jest.fn();
    const { rerender } = await renderHook(
      ({ id }: { id: string }) => useTripTopic(id, onChanged, false),
      { initialProps: { id: TRIP } },
    );
    await act(() => focus());
    await rerender({ id: OTHER });
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('reads again on coming back into view even if the join was switched off while away', async () => {
    const onChanged = jest.fn();
    const { rerender } = await renderHook(
      ({ join }: { join: boolean }) => useTripTopic(TRIP, onChanged, join),
      { initialProps: { join: true } },
    );
    await act(() => focus());
    await act(() => blur());
    await rerender({ join: false });
    await act(() => focus());
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});
