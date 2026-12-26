// M19's route (05 M19; B57): the driver's default car goes into the draft, and none while the extra is off.
import { screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { PublishSeatsRoute } from '../screens/PublishSeatsRoute';

const mockDispatch = jest.fn();
let mockHeld: object | null = null;
let mockForm: object = { seats: 3 };
let mockState: object = { status: 'off' };

jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
}));
jest.mock('../PublishDraftProvider', () => ({
  usePublishDraft: () => ({
    form: mockForm,
    dispatch: mockDispatch,
    unanswered: { read: () => mockHeld, keep: jest.fn() },
  }),
}));
jest.mock('../../vehicles', () => ({
  ...jest.requireActual<object>('../../vehicles'),
  useMyVehicles: () => ({ state: mockState, retry: jest.fn() }),
}));

const car = (id: string, isDefault: boolean) => ({
  id,
  make: 'Zephyrine',
  model: id,
  category: 'compact',
  colour: 'grey',
  isDefault,
});

describe('PublishSeatsRoute (M19)', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    mockHeld = null;
    mockForm = { seats: 3 };
  });

  it('puts the default car in the draft', async () => {
    mockState = { status: 'ready', cars: [car('a', false), car('b', true)] };
    await renderWithI18n(<PublishSeatsRoute />);
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'car', vehicleId: 'b' });
  });

  it('takes a car out of the draft while the extra is off, and shows no row', async () => {
    mockState = { status: 'off' };
    await renderWithI18n(<PublishSeatsRoute />);
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'car', vehicleId: null });
    expect(screen.queryByText('Add a car')).toBeNull();
  });

  it('leaves the draft as it was sent while a publish has no answer, though the cars arrive', async () => {
    mockHeld = { key: 'sent' };
    mockState = { status: 'ready', cars: [car('b', true)] };
    await renderWithI18n(<PublishSeatsRoute />);
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('takes another default car chosen meanwhile: that is a change the driver made', async () => {
    mockHeld = { key: 'sent' };
    mockForm = { seats: 3, vehicleId: 'a' };
    mockState = { status: 'ready', cars: [car('a', false), car('b', true)] };
    await renderWithI18n(<PublishSeatsRoute />);
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'car', vehicleId: 'b' });
  });

  it('leaves the draft as it is while the cars are not read', async () => {
    mockState = { status: 'loading' };
    await renderWithI18n(<PublishSeatsRoute />);
    expect(mockDispatch).not.toHaveBeenCalled();
  });
});
