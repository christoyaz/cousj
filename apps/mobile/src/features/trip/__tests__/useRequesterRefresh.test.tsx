// The waiting request's refresh (useRequesterRefresh, 05 §8): what it listens to and what it leaves alone. The
// reads it makes on M26 are tested with TripRoute.
import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useRequesterRefresh } from '../useRequesterRefresh';

const listeners = new Set<(state: string) => void>();

beforeEach(() => {
  listeners.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _type: string,
    listener: (state: string) => void,
  ) => {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  }) as never);
});

describe('useRequesterRefresh', () => {
  it('stops listening to the app when the page goes', async () => {
    const hook = await renderHook(() => useRequesterRefresh(jest.fn(), true));
    expect(listeners.size).toBe(1);
    await hook.unmount();
    expect(listeners.size).toBe(0);
  });

  it('reads nothing for `active` on an app that was never away', async () => {
    const refetch = jest.fn();
    await renderHook(() => useRequesterRefresh(refetch, true));
    await act(() => listeners.forEach((listener) => listener('active')));
    expect(refetch).not.toHaveBeenCalled();
  });

  it('reads once back when the app left before the page was known to wait', async () => {
    const was = AppState.currentState;
    Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'background' });
    const refetch = jest.fn();
    await renderHook(() => useRequesterRefresh(refetch, true));
    await act(() => listeners.forEach((listener) => listener('active')));
    expect(refetch).toHaveBeenCalledTimes(1);
    Object.defineProperty(AppState, 'currentState', { configurable: true, value: was });
  });
});
