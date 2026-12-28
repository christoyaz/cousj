// M19's route (05 M19; B57): the driver's default car goes into the draft, and none while the extra is off.
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { PublishSeatsRoute } from '../screens/PublishSeatsRoute';

const mockDispatch = jest.fn();
let mockHeld: object | null = null;
let mockForm: object = { seats: 3 };
let mockState: object = { status: 'off' };
const mockPush = jest.fn();
const mockRetry = jest.fn();
let mockFlag = 'on';
jest.mock('../../../lib/feature-flags', () => ({
  useFeatureFlag: () => ({ state: mockFlag, retry: jest.fn() }),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ back: jest.fn(), push: mockPush }),
}));
jest.mock('../PublishDraftProvider', () => ({
  usePublishDraft: () => ({
    form: mockForm,
    dispatch: mockDispatch,
    quote: { status: 'loading' },
    unanswered: { read: () => mockHeld, keep: jest.fn() },
  }),
}));
jest.mock('../../vehicles', () => ({
  ...jest.requireActual<object>('../../vehicles'),
  useMyVehicles: () => ({ state: mockState, retry: mockRetry }),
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
    mockPush.mockClear();
    mockRetry.mockClear();
    mockFlag = 'on';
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

  it('waits for the cars before Next, so a ride never goes out without the car unseen', async () => {
    mockState = { status: 'loading' };
    await renderWithI18n(<PublishSeatsRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('says the cars could not be read, tries again on a press, and lets the driver go on', async () => {
    mockState = { status: 'error' };
    await renderWithI18n(<PublishSeatsRoute />);
    await fireEvent.press(screen.getByRole('button', { name: /Couldn't load your cars\./ }));
    expect(mockRetry).toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(mockPush).toHaveBeenCalledWith('/publish/review');
  });

  it.each(['loading', 'off', 'error'])(
    'shows nothing of the cars and lets Next through while the flag is %s',
    async (flag) => {
      mockFlag = flag;
      for (const status of ['loading', 'error']) {
        mockState = { status };
        mockPush.mockClear();
        const view = await renderWithI18n(<PublishSeatsRoute />);
        expect(screen.queryByTestId('publish-car-error')).toBeNull();
        await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
        expect(mockPush).toHaveBeenCalledWith('/publish/review');
        await view.unmount();
      }
    },
  );

  it('takes the car out of the draft once the flag says off, whatever the list holds', async () => {
    mockFlag = 'off';
    mockState = { status: 'ready', cars: [car('b', true)] };
    await renderWithI18n(<PublishSeatsRoute />);
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'car', vehicleId: null });
    expect(screen.queryByTestId('publish-car')).toBeNull();
  });

  it('keeps the car of a publish with no answer when the extra goes off', async () => {
    mockHeld = { key: 'sent' };
    mockForm = { seats: 3, vehicleId: 'a' };
    mockState = { status: 'off' };
    await renderWithI18n(<PublishSeatsRoute />);
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('shows no car row while a publish sent without a car has no answer', async () => {
    mockHeld = { key: 'sent' };
    mockState = { status: 'ready', cars: [car('b', true)] };
    await renderWithI18n(<PublishSeatsRoute />);
    expect(screen.queryByTestId('publish-car')).toBeNull();
  });

  it('opens the car form from "Add a car", and My cars from the car (05 M19)', async () => {
    mockState = { status: 'ready', cars: [] };
    const view = await renderWithI18n(<PublishSeatsRoute />);
    await fireEvent.press(screen.getByRole('button', { name: /Add a car/ }));
    expect(mockPush).toHaveBeenLastCalledWith('/profile/vehicles/new');
    await view.unmount();
    mockState = { status: 'ready', cars: [car('b', true)] };
    await renderWithI18n(<PublishSeatsRoute />);
    await fireEvent.press(screen.getByTestId('publish-car'));
    expect(mockPush).toHaveBeenLastCalledWith('/profile/vehicles');
  });
});
