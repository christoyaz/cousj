// M63b's route (05 §3.2 `(app)/profile/blocked`, M63b; B39): what Profile's "Blocked members" row opens. A card
// with its own bar (Back, "Blocked members"), BlockedMembersScreen fed by useBlockedMembers, Get help to M67, and a
// snackbar for how an Unblock ended. The hook is a fake; fictitious personas.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { BlockedMembersRoute } from '../screens/BlockedMembersRoute';
import type { BlockedMembersState } from '../screens/BlockedMembersScreen';

const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  push: jest.fn(),
};
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => mockRouter,
}));

const mockRetry = jest.fn();
const mockUnblock = jest.fn<Promise<'unblocked' | 'failed' | null>, [string]>();
let mockState: BlockedMembersState = { status: 'loading' };
let mockUnblocking: string[] = [];
jest.mock('../useBlockedMembers', () => ({
  useBlockedMembers: () => ({
    state: mockState,
    unblockingIds: mockUnblocking,
    unblock: mockUnblock,
    retry: mockRetry,
  }),
}));

const MAYA = { id: '5b000000-0000-4000-8000-000000000001', fullName: 'Maya Khoury' };

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockRouter.canGoBack.mockReturnValue(true);
  mockState = { status: 'ready', members: [MAYA] };
  mockUnblocking = [];
});
afterEach(() => jest.useRealTimers());

describe('BlockedMembersRoute: M63b', () => {
  it('has its own bar: the title and a Back that goes back, or home with nothing to go back to', async () => {
    await renderWithI18n(<BlockedMembersRoute />);
    expect(screen.getByText('Blocked members')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockRouter.canGoBack.mockReturnValue(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('lists the blocked members by full name, and Unblock sends that member', async () => {
    mockUnblock.mockResolvedValue('unblocked');
    await renderWithI18n(<BlockedMembersRoute />);
    expect(screen.getByText('Maya Khoury')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Unblock Maya Khoury' }));
    expect(mockUnblock).toHaveBeenCalledWith(MAYA.id);
    expect(screen.getByText('Maya Khoury is unblocked.')).toBeOnTheScreen();
  });

  it('says so, and keeps the row, when an Unblock failed', async () => {
    mockUnblock.mockResolvedValue('failed');
    await renderWithI18n(<BlockedMembersRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Unblock Maya Khoury' }));
    expect(screen.getByText("Couldn't unblock Maya Khoury. Try again.")).toBeOnTheScreen();
    expect(screen.getByText('Maya Khoury')).toBeOnTheScreen();
  });

  it('lets the snackbar go after its time', async () => {
    mockUnblock.mockResolvedValue('unblocked');
    await renderWithI18n(<BlockedMembersRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Unblock Maya Khoury' }));
    await act(() => {
      jest.advanceTimersByTime(12_000);
    });
    expect(screen.queryByText('Maya Khoury is unblocked.')).toBeNull();
  });

  it('shows the error form with Try again and Get help', async () => {
    mockState = { status: 'error' };
    await renderWithI18n(<BlockedMembersRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRetry).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/help');
  });

  it('shows the empty line when nobody is blocked, and the skeleton while loading', async () => {
    mockState = { status: 'ready', members: [] };
    await renderWithI18n(<BlockedMembersRoute />);
    expect(screen.getByText("You haven't blocked anyone.")).toBeOnTheScreen();
    await screen.unmount();
    mockState = { status: 'loading' };
    await renderWithI18n(<BlockedMembersRoute />);
    expect(screen.getByTestId('blocked-members')).toBeOnTheScreen();
  });

  it('shows the member being unblocked as busy', async () => {
    mockUnblocking = [MAYA.id];
    await renderWithI18n(<BlockedMembersRoute />);
    expect(screen.getByRole('button', { name: 'Unblock Maya Khoury' })).toBeBusy();
  });

  it('says nothing when the page was left before the answer (no outcome)', async () => {
    mockUnblock.mockResolvedValue(null);
    await renderWithI18n(<BlockedMembersRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Unblock Maya Khoury' }));
    expect(screen.queryByText('Maya Khoury is unblocked.')).toBeNull();
    expect(screen.queryByText(/Couldn't unblock/u)).toBeNull();
  });

  it('clears the last line when a new Unblock starts, so the next result is announced', async () => {
    mockState = { status: 'ready', members: [MAYA, { id: 'u2', fullName: 'Jad Nassar' }] };
    mockUnblock.mockResolvedValueOnce('unblocked');
    await renderWithI18n(<BlockedMembersRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Unblock Maya Khoury' }));
    expect(screen.getByText('Maya Khoury is unblocked.')).toBeOnTheScreen();
    let finish: (value: 'unblocked') => void = () => undefined;
    mockUnblock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await fireEvent.press(screen.getByRole('button', { name: 'Unblock Jad Nassar' }));
    expect(screen.queryByText('Maya Khoury is unblocked.')).toBeNull();
    await act(async () => {
      finish('unblocked');
      await Promise.resolve();
    });
    expect(screen.getByText('Jad Nassar is unblocked.')).toBeOnTheScreen();
  });

  it('gives the second of two overlapping results its own line and its own time', async () => {
    mockState = { status: 'ready', members: [MAYA, { id: 'u2', fullName: 'Jad Nassar' }] };
    let maya: (value: 'unblocked') => void = () => undefined;
    let jad: (value: 'failed') => void = () => undefined;
    mockUnblock.mockReturnValueOnce(new Promise((resolve) => (maya = resolve)));
    mockUnblock.mockReturnValueOnce(new Promise((resolve) => (jad = resolve)));
    await renderWithI18n(<BlockedMembersRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Unblock Maya Khoury' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Unblock Jad Nassar' }));
    await act(async () => {
      maya('unblocked');
      await Promise.resolve();
    });
    expect(screen.getByText('Maya Khoury is unblocked.')).toBeOnTheScreen();
    await act(() => {
      jest.advanceTimersByTime(3_500);
    });
    await act(async () => {
      jad('failed');
      await Promise.resolve();
    });
    expect(screen.getByText("Couldn't unblock Jad Nassar. Try again.")).toBeOnTheScreen();
    // The second line has its own time: it is still there 3.5 s later, and gone only after its own.
    await act(() => {
      jest.advanceTimersByTime(3_500);
    });
    expect(screen.getByText("Couldn't unblock Jad Nassar. Try again.")).toBeOnTheScreen();
    await act(() => {
      jest.advanceTimersByTime(12_000);
    });
    expect(screen.queryByText("Couldn't unblock Jad Nassar. Try again.")).toBeNull();
  });
});
