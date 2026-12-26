// M46 wired (05 §3.2 `(app)/profile/vehicles`; review-log X1): the list is read and a row or Add a car is opened.
// The server calls are fakes. Fictitious values only.
import { fireEvent, renderHook, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { MyCarsRoute } from '../screens/MyCarsRoute';
import { useMyVehicles } from '../useMyVehicles';

const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  push: jest.fn(),
};
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const CAR = {
  id: '5b000000-0000-4000-8000-00000000000c',
  vehicleModelId: 7,
  make: 'Zephyrine',
  model: 'Moulin',
  variant: null,
  category: 'compact',
  modelYear: 2020,
  colour: 'grey',
  plate: 'X123',
  isDefault: true,
};
const mockList = jest.fn();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  listMyVehicles: (...args: unknown[]) => mockList(...args) as unknown,
}));

const ok = (data: unknown) => Promise.resolve({ data, error: null });
const refused = (code: string, params: object = {}) =>
  Promise.resolve({ data: null, error: { code, params, hint: null } });

beforeEach(() => {
  jest.clearAllMocks();
  mockList.mockReturnValue(ok([CAR]));
});

describe('MyCarsRoute', () => {
  it('lists the cars and opens one, or a new one', async () => {
    await renderWithI18n(<MyCarsRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: /Zephyrine Moulin 2020/u }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/profile/vehicles/${CAR.id}`);
    await fireEvent.press(screen.getByRole('button', { name: 'Add a car' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/profile/vehicles/new');
  });

  it('keeps no car once the server says the extra is off', async () => {
    mockList.mockReturnValue(
      refused('invalid_input', { field: 'vehicles', rule: 'not_available' }),
    );
    const { result } = await renderHook(() => useMyVehicles());
    await waitFor(() => expect(result.current.state).toEqual({ status: 'off' }));
  });

  it('says the cars could not be read and reads again', async () => {
    mockList.mockReturnValueOnce(refused('unknown'));
    await renderWithI18n(<MyCarsRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Zephyrine Moulin 2020')).toBeOnTheScreen();
  });
});
