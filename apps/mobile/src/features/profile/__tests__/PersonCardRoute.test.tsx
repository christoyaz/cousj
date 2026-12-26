// M35's route (05 §3.2 `(app)/person/[userId]`, M35, M68; B26): it reads the card of the `userId` param
// through usePersonCard (the hook has its own suite) and shows the loading, error and not-found states as the
// other routes do. Fictitious personas only; the hook is a fake, so no client is made.
import type { PersonCard } from '@cousj/api-client';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import type { PersonCardQuery } from '../profile-reads-queries';
import { PersonCardRoute } from '../screens/PersonCardRoute';

// M68 comes from features/boot, whose barrel reaches AsyncStorage (B24): its Jest stand-in.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const MAYA_ID = '5b000000-0000-4000-8000-000000000001';

// The driver's car (get_trip_vehicle), read by TripCar.
const mockCarRead = jest.fn(() =>
  Promise.resolve({
    data: {
      car: {
        make: 'Zephyrine',
        model: 'Moulin',
        category: 'family_sedan',
        colour: 'grey',
        plate: null,
      },
    },
    error: null,
  }),
);
// The trip the card was opened from (get_trip): who drives it.
const mockTripRead = jest.fn(() =>
  Promise.resolve({ data: { driver: { id: mockDriverOfTrip } }, error: null }),
);
let mockDriverOfTrip = '';
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  getTripVehicle: (...args: unknown[]) => mockCarRead(...(args as [])),
  getTrip: (...args: unknown[]) => mockTripRead(...(args as [])),
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const mockParams: { userId?: string | string[]; context?: string } = {};
const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  push: jest.fn(),
};
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
}));

const mockRetry = jest.fn();
const mockUsePersonCard = jest.fn<{ query: PersonCardQuery; retry: () => void }, [string]>();
jest.mock('../profile-reads-queries', () => ({
  usePersonCard: (userId: string) => mockUsePersonCard(userId),
}));

const MAYA: PersonCard = {
  id: MAYA_ID,
  firstName: 'Maya',
  lastName: 'Khoury',
  verified: true,
  faculty: { code: 'FTEST', name: 'Faculty of Testing' },
  isDemo: false,
};

function reads(query: PersonCardQuery): void {
  mockUsePersonCard.mockReturnValue({ query, retry: mockRetry });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockParams.userId = MAYA_ID;
  delete mockParams.context;
  mockDriverOfTrip = MAYA_ID;
  mockRouter.canGoBack.mockReturnValue(true);
});

describe('PersonCardRoute: M35', () => {
  it('reads the card of the userId param and shows it: the full name, Verified, the plain USJ line, the faculty', async () => {
    reads({ status: 'ready', card: MAYA });
    await renderWithI18n(<PersonCardRoute />);
    expect(mockUsePersonCard).toHaveBeenCalledWith(MAYA_ID);
    expect(screen.getByText('Maya Khoury')).toBeOnTheScreen();
    expect(screen.getByLabelText('Verified. Has completed a trip on CoUSJ')).toBeOnTheScreen();
    expect(screen.getByText('Signed in with a USJ account')).toBeOnTheScreen();
    expect(screen.getByText('Faculty of Testing')).toBeOnTheScreen();
  });

  it('scrolls the card, so Report and Block stay reachable in landscape and at large text', async () => {
    reads({ status: 'ready', card: MAYA });
    await renderWithI18n(<PersonCardRoute />);
    const scroll = screen.getByTestId('person-card-scroll');
    expect(within(scroll).getByRole('button', { name: 'Report' })).toBeOnTheScreen();
    expect(within(scroll).getByRole('button', { name: 'Block' })).toBeOnTheScreen();
  });

  it('passes the counts and the average of the card to the screen (B76)', async () => {
    reads({
      status: 'ready',
      card: {
        ...MAYA,
        rating: { average: 5, count: 3 },
        reliability: { lateCancellations: 0, noShows: 1, lateArrivals: 0 },
      },
    });
    await renderWithI18n(<PersonCardRoute />);
    expect(screen.getByText('5.0 (3)')).toBeOnTheScreen();
    expect(screen.getByText('1 no-show')).toBeOnTheScreen();
  });

  it("shows the driver's car when opened from a trip, and reads none without one (05 M35, X1)", async () => {
    reads({ status: 'ready', card: MAYA });
    const view = await renderWithI18n(<PersonCardRoute />);
    expect(mockCarRead).not.toHaveBeenCalled();
    await view.unmount();
    mockParams.context = 'trip:6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
    await renderWithI18n(<PersonCardRoute />);
    expect(await screen.findByText('Grey Zephyrine Moulin')).toBeOnTheScreen();
    expect(mockCarRead).toHaveBeenCalledWith(
      expect.anything(),
      '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
      expect.anything(),
    );
  });

  it("shows no car under someone who is not that trip's driver, and reads nothing for a context that is no id", async () => {
    reads({ status: 'ready', card: MAYA });
    mockDriverOfTrip = '5b000000-0000-4000-8000-000000000009';
    mockParams.context = 'trip:6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
    const view = await renderWithI18n(<PersonCardRoute />);
    await waitFor(() => expect(mockTripRead).toHaveBeenCalled());
    expect(screen.queryByText('Grey Zephyrine Moulin')).toBeNull();
    expect(mockCarRead).not.toHaveBeenCalled();
    await view.unmount();
    mockTripRead.mockClear();
    mockParams.context = 'trip:garbage';
    await renderWithI18n(<PersonCardRoute />);
    expect(mockTripRead).not.toHaveBeenCalled();
    expect(mockCarRead).not.toHaveBeenCalled();
  });

  it('shows nothing in place of Verified and the faculty when there are none, and never a role', async () => {
    reads({
      status: 'ready',
      card: { ...MAYA, firstName: 'Jad', lastName: 'Tannous', verified: false, faculty: null },
    });
    await renderWithI18n(<PersonCardRoute />);
    expect(screen.getByText('Jad Tannous')).toBeOnTheScreen();
    expect(screen.queryByText(/verified/iu)).toBeNull();
    expect(screen.queryByText('Faculty of Testing')).toBeNull();
    expect(screen.queryByText(/student|teacher|staff|role/iu)).toBeNull();
  });

  it('Report and Block open M62 and M63 for this member', async () => {
    reads({ status: 'ready', card: MAYA });
    await renderWithI18n(<PersonCardRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Report' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/report/new?subject=user&id=${MAYA_ID}`);
    await fireEvent.press(screen.getByRole('button', { name: 'Block' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/block/${MAYA_ID}`);
  });

  it('while loading: the placeholder after 300 ms, said "Loading this member", and no actions', async () => {
    jest.useFakeTimers();
    reads({ status: 'loading' });
    await renderWithI18n(<PersonCardRoute />);
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
    });
    expect(screen.getByTestId('person-card-loading')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Loading this member', { includeHiddenElements: true }),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Report' })).toBeNull();
    jest.useRealTimers();
  });

  it('a failed read is S-ERR with its mapped line; Try again reads again, and shows busy while it runs', async () => {
    reads({ status: 'error', error: { code: 'network', params: {} }, retrying: false });
    await renderWithI18n(<PersonCardRoute />);
    expect(screen.getByText('No connection. Check your network and try again.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRetry).toHaveBeenCalledTimes(1);
  });

  it('a failed read has Get help, which opens M67 (B26)', async () => {
    reads({ status: 'error', error: { code: 'network', params: {} }, retrying: false });
    await renderWithI18n(<PersonCardRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/help');
  });

  it('while the retry runs, Try again is busy', async () => {
    reads({ status: 'error', error: { code: 'timeout', params: {} }, retrying: true });
    await renderWithI18n(<PersonCardRoute />);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeBusy();
  });

  it('not_found is M68, which never says "blocked"', async () => {
    reads({ status: 'notFound' });
    await renderWithI18n(<PersonCardRoute />);
    expect(screen.getByText(/This page isn't available/u)).toBeOnTheScreen();
    expect(screen.queryByText(/block/iu)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Report' })).toBeNull();
  });

  it('a userId that is missing or a list is M68 with no call for a card', async () => {
    reads({ status: 'notFound' });
    mockParams.userId = ['a', 'b'];
    await renderWithI18n(<PersonCardRoute />);
    expect(mockUsePersonCard).toHaveBeenCalledWith('');
    expect(screen.getByText(/This page isn't available/u)).toBeOnTheScreen();
  });

  it('Close is a 48 dp-named button that goes back, or to the index when the page was opened first', async () => {
    reads({ status: 'ready', card: MAYA });
    await renderWithI18n(<PersonCardRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockRouter.canGoBack.mockReturnValue(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });
});
