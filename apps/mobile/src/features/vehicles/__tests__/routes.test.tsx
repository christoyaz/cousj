import { KeyboardAvoidingView, Platform } from 'react-native';
import { TopOffset } from '../../../ui/RibbonFrame';
// M46 and M47 wired (05 §3.2 `(app)/profile/vehicles`; review-log X1): the list is read, Save sends one
// upsert_vehicle with a key and goes back, Remove sends delete_vehicle, and a refusal stays on the form. The
// server calls are fakes. Fictitious values only.
import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { CarFormRoute } from '../screens/CarFormRoute';
import { MyCarsRoute } from '../screens/MyCarsRoute';
import { SEARCH_DELAY_MS, useModelSearch } from '../useModelSearch';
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
let mockKeys = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => `0000000${++mockKeys}-0000-4000-8000-000000000000`,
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
  mockKeys = 0;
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

describe('CarFormRoute: what a tap sends, and what stays', () => {
  async function fill() {
    await fireEvent.press(screen.getByRole('button', { name: "My model isn't listed" }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Compact' }));
    await act(() => fireEvent.changeText(screen.getByLabelText('Year'), '2019'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Blue' }));
    await act(() => fireEvent.changeText(screen.getByLabelText('Plate'), 'X5'));
  }
  const save = () => fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  const keys = () => mockSave.mock.calls.map(([, input]) => input['clientRequestId']);

  it('keeps one key for a retry and makes a new one after an edit', async () => {
    mockSave.mockReturnValue(refused('unknown'));
    await renderWithI18n(<CarFormRoute />);
    await fill();
    await save();
    await save();
    await act(() => fireEvent.changeText(screen.getByLabelText('Plate'), 'X6'));
    await save();
    const [first, again, edited] = keys();
    expect(again).toBe(first);
    expect(edited).not.toBe(first);
  });

  it('stays on the form when the removal is refused', async () => {
    mockId = CAR.id;
    mockDelete.mockReturnValue(refused('vehicle_in_use'));
    await renderWithI18n(<CarFormRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove this car' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove' }));
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeOnTheScreen();
  });

  it('says the car is gone when a save finds none', async () => {
    mockSave.mockReturnValue(refused('not_found'));
    await renderWithI18n(<CarFormRoute />);
    await fill();
    await save();
    expect(screen.getByText("This car isn't here any more.")).toBeOnTheScreen();
  });

  it('stays usable when the call itself fails', async () => {
    mockSave.mockImplementation(() => Promise.reject(new Error('lost')));
    await renderWithI18n(<CarFormRoute />);
    await fill();
    await save();
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('takes no second tap while a save is under way', async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockSave.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await renderWithI18n(<CarFormRoute />);
    await fill();
    await save();
    expect(screen.getByRole('button', { name: 'Save' })).toBeBusy();
    await act(() => answer({ data: CAR, error: null }));
  });

  it('hides Back from the screen reader while the removal is asked', async () => {
    mockId = CAR.id;
    await renderWithI18n(<CarFormRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove this car' }));
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Back' })).toBeOnTheScreen();
  });

  it('searches what is typed and saves the model picked', async () => {
    mockSearch.mockReturnValue(
      ok([
        { id: 7, make: 'Zephyrine', model: 'Moulin', variant: null, yearFrom: 2018, yearTo: 2022 },
      ]),
    );
    mockSave.mockReturnValue(ok(CAR));
    await renderWithI18n(<CarFormRoute />);
    await act(() => fireEvent.changeText(screen.getByLabelText('Make or model'), 'mou'));
    await fireEvent.press(await screen.findByRole('button', { name: /Zephyrine Moulin/u }));
    await act(() => fireEvent.changeText(screen.getByLabelText('Year'), '2020'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Blue' }));
    await act(() => fireEvent.changeText(screen.getByLabelText('Plate'), 'X5'));
    await save();
    expect(mockSave.mock.calls[0]?.[1]).toMatchObject({ modelId: 7, fallbackCategory: null });
  });
});

describe('useModelSearch', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
  const found = (name: string) => ({ id: 1, make: name });

  it('asks once, after the typing pauses', async () => {
    const { result } = await renderHook(() => useModelSearch());
    await act(() => result.current.search('mo', null));
    await wait(SEARCH_DELAY_MS - 1);
    await act(() => result.current.search('mou', 2020));
    await wait(SEARCH_DELAY_MS - 1);
    expect(mockSearch).not.toHaveBeenCalled();
    await wait(1);
    expect(mockSearch).toHaveBeenCalledTimes(1);
    expect((mockSearch.mock.calls[0] as unknown[])[1]).toEqual({ query: 'mou', year: 2020 });
  });

  it('lets only the newest query answer', async () => {
    let late: (value: unknown) => void = () => undefined;
    mockSearch.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    mockSearch.mockReturnValueOnce(ok([found('New')]));
    const { result } = await renderHook(() => useModelSearch());
    await act(() => result.current.search('old', null));
    await wait(SEARCH_DELAY_MS);
    await act(() => result.current.search('new', null));
    await wait(SEARCH_DELAY_MS);
    await act(() => late({ data: [found('Old')], error: null }));
    expect(result.current.results).toEqual([found('New')]);
  });

  it('says a failure is one, and an emptied field clears', async () => {
    mockSearch.mockReturnValueOnce(refused('unknown'));
    const { result } = await renderHook(() => useModelSearch());
    await act(() => result.current.search('mou', null));
    expect(result.current.searching).toBe(true);
    await wait(SEARCH_DELAY_MS);
    expect(result.current).toMatchObject({ failed: true, searching: false, results: [] });
    await act(() => result.current.search('', null));
    expect(result.current).toMatchObject({ failed: false, searching: false, results: [] });
  });
});
