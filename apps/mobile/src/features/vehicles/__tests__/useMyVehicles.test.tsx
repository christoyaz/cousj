// The read behind M46, M19 and M20: what it says while it reads again, and once the extra is known to be off.
import { act, renderHook } from '@testing-library/react-native';
import { useMyVehicles } from '../useMyVehicles';

const mockList = jest.fn();
let mockFocus: () => void | (() => void) = () => undefined;
jest.mock('@cousj/api-client', () => ({ listMyVehicles: () => mockList() as unknown }));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    mockFocus = effect;
    const react = jest.requireActual<typeof import('react')>('react');
    react.useEffect(effect, [effect]);
  },
}));

const car = { id: 'a' };
const answers = (data: object[]) => Promise.resolve({ data, error: null });
const off = () => Promise.resolve({ data: null, error: { params: { rule: 'not_available' } } });
const never = () => new Promise(() => undefined);

const again = () => act(() => Promise.resolve().then(() => void mockFocus()));

// What the hook remembers lasts as long as the app: the "off" test stays last.
describe('useMyVehicles', () => {
  beforeEach(() => mockList.mockReset());

  it('reads again as loading for a driver who had no car: one may have just been added', async () => {
    mockList.mockImplementationOnce(() => answers([])).mockImplementation(never);
    const { result } = await renderHook(() => useMyVehicles());
    expect(result.current.state).toEqual({ status: 'ready', cars: [] });
    await again();
    expect(result.current.state).toEqual({ status: 'loading' });
  });

  it('keeps the cars on screen while it reads them again', async () => {
    mockList.mockImplementationOnce(() => answers([car])).mockImplementation(never);
    const { result } = await renderHook(() => useMyVehicles());
    await again();
    expect(result.current.state).toEqual({ status: 'ready', cars: [car] });
  });

  it('starts as off once the extra was answered off, and stays so if a later read fails', async () => {
    mockList
      .mockImplementationOnce(off)
      .mockImplementation(() => Promise.reject(new Error('offline')));
    const first = await renderHook(() => useMyVehicles());
    expect(first.result.current.state).toEqual({ status: 'off' });
    await first.unmount();
    const second = await renderHook(() => useMyVehicles());
    expect(second.result.current.state).toEqual({ status: 'off' });
  });
});
