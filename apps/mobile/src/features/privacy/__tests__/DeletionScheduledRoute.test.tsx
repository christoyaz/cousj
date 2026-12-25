// The route of the deletion-scheduled page (`deletion-scheduled`, 05 §3.2 as built; B43): the due date comes from the
// boot state (the server's date), the trip button from get_deletion_blockers (trip_in_progress), Sign out is the
// phone's own. Fictitious data.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { BootState } from '../../boot/boot-machine';
import { renderWithI18n } from '../../../test/render';
import { DeletionScheduledRoute } from '../screens/DeletionScheduledRoute';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const TRIP = 'a2800000-0000-4000-8000-000000000001';
let mockBlockers: unknown[] | 'error';
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: () => ({
      abortSignal: () =>
        Promise.resolve(
          mockBlockers === 'error'
            ? { data: null, error: { message: 'down' }, status: 503 }
            : { data: mockBlockers, error: null, status: 200 },
        ),
    }),
  }),
}));

const mockState: { value: BootState | null } = { value: null };
jest.mock('../../boot', () => ({
  ...jest.requireActual<object>('../../boot'),
  useBoot: () => ({ state: mockState.value, retry: jest.fn() }),
}));

const mockSignOut = jest.fn<Promise<void>, []>();
jest.mock('../../restricted', () => ({ signOutHere: () => mockSignOut() }));

const mockReplace = jest.fn<undefined, [unknown]>();
const mockPush = jest.fn<undefined, [unknown]>();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ replace: mockReplace, push: mockPush, back: jest.fn() }),
}));

beforeEach(() => {
  mockBlockers = [];
  mockState.value = {
    kind: 'deletionScheduled',
    dueAt: '2027-01-03T09:00:00+00:00',
    offline: false,
  };
  mockSignOut.mockReset().mockResolvedValue(undefined);
  mockReplace.mockClear();
  mockPush.mockClear();
});

describe('DeletionScheduledRoute', () => {
  it('shows the date of the boot state', async () => {
    await renderWithI18n(<DeletionScheduledRoute />);
    expect(
      await screen.findByText(/Your account is deleted by Sun 3 Jan, or later if a trip/u),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Open my trip' })).toBeNull();
  });

  it('offers the trip in progress and opens its day page', async () => {
    mockBlockers = [{ kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' }];
    await renderWithI18n(<DeletionScheduledRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Open my trip' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/trip/[tripId]/day',
      params: { tripId: TRIP },
    });
  });

  it('does not offer a dispute as a trip, and shows the page when the list cannot be read', async () => {
    mockBlockers = [{ kind: 'open_dispute', id: TRIP, action: 'wait_for_staff' }];
    await renderWithI18n(<DeletionScheduledRoute />);
    expect(await screen.findByText(/Your account is deleted by Sun 3 Jan/u)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Open my trip' })).toBeNull();
  });

  it('shows the page when the blockers cannot be read', async () => {
    mockBlockers = 'error';
    await renderWithI18n(<DeletionScheduledRoute />);
    expect(await screen.findByText(/Your account is deleted by Sun 3 Jan/u)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Open my trip' })).toBeNull();
  });

  it('signs out on this phone, then goes to the index', async () => {
    await renderWithI18n(<DeletionScheduledRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('shows nothing of its own when the boot state is another one', async () => {
    mockState.value = { kind: 'active', offline: false };
    await renderWithI18n(<DeletionScheduledRoute />);
    expect(screen.queryByText(/Your account is deleted by/u)).toBeNull();
  });
});
