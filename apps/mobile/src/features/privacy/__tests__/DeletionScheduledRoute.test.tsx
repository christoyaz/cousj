// The route of the deletion-scheduled page (`deletion-scheduled`, 05 §3.2 as built; B43): the due date comes from the
// boot state (the server's date), the trip button from get_deletion_blockers (trip_in_progress), Sign out is the
// phone's own. Fictitious data.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { AppStateStatus } from 'react-native';
import { AppState } from 'react-native';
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

const mockFocus: { current: (() => void | (() => void)) | null } = { current: null };
const mockReplace = jest.fn<undefined, [unknown]>();
const mockPush = jest.fn<undefined, [unknown]>();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ replace: mockReplace, push: mockPush, back: jest.fn() }),
  // The page is focused while it is mounted; the first focus is the first read's. A test focuses it again by hand.
  useFocusEffect: (effect: () => void | (() => void)) => {
    mockFocus.current = effect;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require('react') as typeof import('react');
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(effect, []);
  },
}));

beforeEach(() => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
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

  it('does not offer a dispute as a trip', async () => {
    mockBlockers = [{ kind: 'open_dispute', id: TRIP, action: 'wait_for_staff' }];
    await renderWithI18n(<DeletionScheduledRoute />);
    expect(await screen.findByText(/Your account is deleted by Sun 3 Jan/u)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Open my trip' })).toBeNull();
  });

  it('says so and offers Try again when the blockers cannot be read, then shows the trip', async () => {
    mockBlockers = 'error';
    await renderWithI18n(<DeletionScheduledRoute />);
    expect(await screen.findByText(/Your account is deleted by Sun 3 Jan/u)).toBeOnTheScreen();
    expect(
      await screen.findByText('We could not check whether a trip of yours is still running.'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Open my trip' })).toBeNull();
    mockBlockers = [{ kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' }];
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Open my trip' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('reads the blockers again when the app returns to the foreground', async () => {
    let listener: (next: AppStateStatus) => void = () => undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      listener = handler;
      return { remove: jest.fn() };
    });
    mockBlockers = [];
    await renderWithI18n(<DeletionScheduledRoute />);
    expect(await screen.findByText(/Your account is deleted by Sun 3 Jan/u)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Open my trip' })).toBeNull();
    mockBlockers = [{ kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' }];
    await act(async () => {
      listener('active');
      await Promise.resolve();
    });
    expect(await screen.findByRole('button', { name: 'Open my trip' })).toBeOnTheScreen();
  });

  it('reads the blockers again when the page is focused again', async () => {
    mockBlockers = [];
    await renderWithI18n(<DeletionScheduledRoute />);
    expect(await screen.findByText(/Your account is deleted by Sun 3 Jan/u)).toBeOnTheScreen();
    mockBlockers = [{ kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' }];
    await act(async () => {
      mockFocus.current?.();
      await Promise.resolve();
    });
    expect(await screen.findByRole('button', { name: 'Open my trip' })).toBeOnTheScreen();
  });

  it('keeps the trip it knew while a later read is out or fails', async () => {
    let listener: (next: AppStateStatus) => void = () => undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      listener = handler;
      return { remove: jest.fn() };
    });
    mockBlockers = [{ kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' }];
    await renderWithI18n(<DeletionScheduledRoute />);
    expect(await screen.findByRole('button', { name: 'Open my trip' })).toBeOnTheScreen();
    mockBlockers = 'error';
    await act(async () => {
      listener('active');
      await Promise.resolve();
    });
    await waitFor(() => expect(mockBlockers).toBe('error'));
    expect(screen.getByRole('button', { name: 'Open my trip' })).toBeOnTheScreen();
    expect(
      screen.queryByText('We could not check whether a trip of yours is still running.'),
    ).toBeNull();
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
