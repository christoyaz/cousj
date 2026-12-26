import { KeyboardAvoidingView, Platform } from 'react-native';
import { TopOffset } from '../../../ui/RibbonFrame';
// M46 and M47 wired (05 §3.2 `(app)/profile/vehicles`; review-log X1): the list is read, Save sends one
// upsert_vehicle with a key and goes back, Remove sends delete_vehicle, and a refusal stays on the form. The
// server calls are fakes. Fictitious values only.
import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { CarFormRoute } from '../screens/CarFormRoute';
import { MyCarsRoute } from '../screens/MyCarsRoute';
import { useMyVehicles } from '../useMyVehicles';

const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  push: jest.fn(),
};
let mockId = 'new';
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ vehicleId: mockId }),
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000001-0000-4000-8000-000000000000' }));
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
const mockSave = jest.fn<unknown, [unknown, Record<string, unknown>]>();
const mockDelete = jest.fn<unknown, [unknown, string]>();
const mockSearch = jest.fn();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  listMyVehicles: (...args: unknown[]) => mockList(...args) as unknown,
  upsertVehicle: (client: unknown, input: Record<string, unknown>) => mockSave(client, input),
  deleteVehicle: (client: unknown, id: string) => mockDelete(client, id),
  searchVehicleModels: (...args: unknown[]) => mockSearch(...args) as unknown,
}));

const ok = (data: unknown) => Promise.resolve({ data, error: null });
const refused = (code: string, params: object = {}) =>
  Promise.resolve({ data: null, error: { code, params, hint: null } });

beforeEach(() => {
  jest.clearAllMocks();
  mockId = 'new';
  mockList.mockReturnValue(ok([CAR]));
  mockSearch.mockReturnValue(ok([]));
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

describe('CarFormRoute', () => {
  async function fill() {
    await fireEvent.press(screen.getByRole('button', { name: "My model isn't listed" }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Compact' }));
    await act(() => fireEvent.changeText(screen.getByLabelText('Year'), '2019'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Blue' }));
    await act(() => fireEvent.changeText(screen.getByLabelText('Plate'), 'X5'));
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  }

  it('saves a new car once, with a key, and goes back', async () => {
    mockSave.mockReturnValue(ok(CAR));
    await renderWithI18n(<CarFormRoute />);
    await fill();
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockSave.mock.calls[0]?.[1]).toMatchObject({
      id: null,
      fallbackCategory: 'compact',
      clientRequestId: '00000001-0000-4000-8000-000000000000',
    });
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('stays on the form and says why when the server refuses', async () => {
    mockSave.mockReturnValue(refused('limit_reached', { max: 3 }));
    await renderWithI18n(<CarFormRoute />);
    await fill();
    expect(screen.getByText('You can have up to 3. Remove one to add another.')).toBeOnTheScreen();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('opens an existing car and removes it', async () => {
    mockId = CAR.id;
    mockDelete.mockReturnValue(ok({ id: CAR.id }));
    await renderWithI18n(<CarFormRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove this car' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove' }));
    expect(mockDelete.mock.calls[0]?.[1]).toBe(CAR.id);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });
});

describe('CarFormRoute: a car that is gone, and a year the model refuses', () => {
  it('says the car is no longer there instead of offering to read again for ever', async () => {
    mockId = '5b000000-0000-4000-8000-0000000000ff';
    await renderWithI18n(<CarFormRoute />);
    expect(await screen.findByText("This car isn't here any more.")).toBeOnTheScreen();
  });

  it('names the year when the server refuses it', async () => {
    mockId = CAR.id;
    mockSave.mockReturnValue(
      refused('invalid_input', { field: 'model_year', rule: 'out_of_range' }),
    );
    await renderWithI18n(<CarFormRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Save' }));
    expect(screen.getByText('This model was not sold in that year.')).toBeOnTheScreen();
  });
});

describe('CarFormRoute: a refused year is not kept against a new one', () => {
  it('drops the year refusal once the year is changed', async () => {
    mockId = CAR.id;
    mockSave.mockReturnValue(
      refused('invalid_input', { field: 'model_year', rule: 'out_of_range' }),
    );
    await renderWithI18n(<CarFormRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Save' }));
    await fireEvent.changeText(screen.getByLabelText('Year'), '2021');
    expect(screen.queryByText('This model was not sold in that year.')).toBeNull();
  });
});

describe('CarFormRoute: the keyboard, and the extra off', () => {
  it('lifts Save above the keyboard on Android, whose window does not resize', async () => {
    const before = Platform.OS;
    Platform.OS = 'android';
    const draw = jest.spyOn(KeyboardAvoidingView.prototype, 'render');
    await renderWithI18n(<CarFormRoute />);
    Platform.OS = before;
    const view = draw.mock.contexts.at(-1) as { props: { behavior?: string } };
    expect(view.props.behavior).toBe('padding');
    draw.mockRestore();
  });

  it('offers no form for a new car while the extra is off', async () => {
    mockList.mockReturnValue(
      refused('invalid_input', { field: 'vehicles', rule: 'not_available' }),
    );
    await renderWithI18n(<CarFormRoute />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});

describe('CarFormRoute under the ribbon', () => {
  it('counts what the ribbon takes when it clears the keyboard (05 §4.7)', async () => {
    const draw = jest.spyOn(KeyboardAvoidingView.prototype, 'render');
    await renderWithI18n(
      <TopOffset.Provider value={72}>
        <CarFormRoute />
      </TopOffset.Provider>,
    );
    const view = draw.mock.contexts.at(-1) as { props: { keyboardVerticalOffset?: number } };
    expect(view.props.keyboardVerticalOffset).toBe(72);
    draw.mockRestore();
  });
});
