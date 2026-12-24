// M63's route (05 §3.2 `(app)/block/[userId]`, M63; B39): what the person card's Block opens. It reads the member's
// name (usePersonCard) and the shared upcoming trips the block would cancel (useBlockEffects), shows BlockSheet in a
// modal sheet over a plain page, runs `block_user` on Block, says "<name> is blocked." in a snackbar and goes home
// when it goes (the card the member came from now belongs to a member out of reach). `not_found` from either read,
// and a bad id, are M68 and never say "blocked" before the block. Fictitious personas; the hooks are fakes.
import type { PersonCard } from '@cousj/api-client';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import type { PersonCardQuery } from '../../profile/profile-reads-queries';
import { BlockRoute } from '../screens/BlockRoute';
import type { BlockEffectsQuery } from '../useBlockEffects';

// M68 comes from features/boot, whose barrel reaches AsyncStorage (B24): its Jest stand-in.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const MAYA_ID = '5b000000-0000-4000-8000-000000000001';

const mockParams: { userId?: string | string[] } = {};
const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  dismissTo: jest.fn(),
  push: jest.fn(),
};
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
}));

const mockUsePersonCard = jest.fn<{ query: PersonCardQuery; retry: () => void }, [string]>();
jest.mock('../../profile/profile-reads-queries', () => ({
  usePersonCard: (userId: string) => mockUsePersonCard(userId),
}));

const mockRetryEffects = jest.fn();
const mockUseBlockEffects = jest.fn<{ query: BlockEffectsQuery; retry: () => void }, [string]>();
jest.mock('../useBlockEffects', () => ({
  useBlockEffects: (userId: string) => mockUseBlockEffects(userId),
}));

const mockBlock = jest.fn<Promise<'blocked' | 'failed' | null>, [string]>();
const mockResetBlock = jest.fn();
let mockStatus = 'idle';
jest.mock('../useBlockMember', () => ({
  useBlockMember: () => ({ status: mockStatus, block: mockBlock, reset: mockResetBlock }),
}));

const MAYA: PersonCard = {
  id: MAYA_ID,
  firstName: 'Maya',
  lastName: 'Khoury',
  verified: true,
  faculty: null,
  isDemo: false,
};
const TRIP = {
  tripId: 't1',
  departureAt: '2026-12-28T04:25:00Z', // Mon 28 Dec, 06:25 in Beirut
  direction: 'to_campus' as const,
  campusShortName: 'CST',
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockParams.userId = MAYA_ID;
  mockStatus = 'idle';
  mockRouter.canGoBack.mockReturnValue(true);
  mockUsePersonCard.mockReturnValue({ query: { status: 'ready', card: MAYA }, retry: jest.fn() });
  mockUseBlockEffects.mockReturnValue({
    query: { status: 'ready', effects: [TRIP] },
    retry: mockRetryEffects,
  });
});
afterEach(() => jest.useRealTimers());

describe('BlockRoute: M63 from the person card', () => {
  it('reads the member and the shared trips of the userId param, and asks "Block <full name>?"', async () => {
    await renderWithI18n(<BlockRoute />);
    expect(mockUsePersonCard).toHaveBeenCalledWith(MAYA_ID);
    expect(mockUseBlockEffects).toHaveBeenCalledWith(MAYA_ID);
    expect(screen.getByRole('header', { name: 'Block Maya Khoury?' })).toBeOnTheScreen();
  });

  it('lists each shared trip the block cancels, in Beirut time, with the campus from the read', async () => {
    await renderWithI18n(<BlockRoute />);
    expect(screen.getByText(/To CST/)).toBeOnTheScreen();
    expect(screen.getByText(/06:25/)).toBeOnTheScreen();
  });

  it('says "From <campus>" for a trip leaving the campus', async () => {
    mockUseBlockEffects.mockReturnValue({
      query: { status: 'ready', effects: [{ ...TRIP, direction: 'from_campus' }] },
      retry: mockRetryEffects,
    });
    await renderWithI18n(<BlockRoute />);
    expect(screen.getByText(/From CST/)).toBeOnTheScreen();
  });

  it('keeps Block off until the shared trips are known, and offers Try again when the read failed', async () => {
    mockUseBlockEffects.mockReturnValue({
      query: { status: 'loading' },
      retry: mockRetryEffects,
    });
    await renderWithI18n(<BlockRoute />);
    expect(screen.getByRole('button', { name: 'Block' })).toBeDisabled();
    await screen.unmount();
    mockUseBlockEffects.mockReturnValue({
      query: { status: 'error', error: { code: 'unknown', params: {} }, retrying: false },
      retry: mockRetryEffects,
    });
    await renderWithI18n(<BlockRoute />);
    expect(screen.getByRole('button', { name: 'Block' })).toBeDisabled();
    await fireEvent.press(
      screen.getByRole('button', { name: /Couldn't check your shared trips.*Try again/u }),
    );
    expect(mockRetryEffects).toHaveBeenCalledTimes(1);
  });

  it('blocks the member on Block, then says so and goes home only when the snackbar goes', async () => {
    mockBlock.mockResolvedValue('blocked');
    await renderWithI18n(<BlockRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Block' }));
    expect(mockBlock).toHaveBeenCalledWith(MAYA_ID);
    expect(screen.getByText('Maya Khoury is blocked.')).toBeOnTheScreen();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    await act(() => {
      jest.advanceTimersByTime(12_000);
    });
    // dismissTo, not replace: a replace would leave the blocked member's card in the stack under Home.
    expect(mockRouter.dismissTo).toHaveBeenCalledWith('/');
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('keeps the sheet open, and says nothing was blocked, when the block fails', async () => {
    mockBlock.mockResolvedValue('failed');
    mockStatus = 'error';
    await renderWithI18n(<BlockRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Block' }));
    expect(screen.getByText("Couldn't block Maya Khoury. Try again.")).toBeOnTheScreen();
    expect(screen.queryByText('Maya Khoury is blocked.')).toBeNull();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('goes back from Cancel, and goes home when there is nothing to go back to', async () => {
    await renderWithI18n(<BlockRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockResetBlock).toHaveBeenCalledTimes(1);
    await screen.unmount();
    mockRouter.canGoBack.mockReturnValue(false);
    await renderWithI18n(<BlockRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('cannot be cancelled while the block runs', async () => {
    mockStatus = 'blocking';
    await renderWithI18n(<BlockRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});

describe('BlockRoute: what it will not show', () => {
  it('is M68, never saying "blocked", for a member the server does not show', async () => {
    mockUsePersonCard.mockReturnValue({ query: { status: 'notFound' }, retry: jest.fn() });
    await renderWithI18n(<BlockRoute />);
    expect(screen.queryByRole('header', { name: /^Block / })).toBeNull();
    expect(screen.queryByText(/blocked/i)).toBeNull();
  });

  it('is M68 when the shared-trips read says not_found, and for a missing or listed id', async () => {
    mockUseBlockEffects.mockReturnValue({ query: { status: 'notFound' }, retry: jest.fn() });
    await renderWithI18n(<BlockRoute />);
    expect(screen.queryByRole('header', { name: /^Block / })).toBeNull();
    await screen.unmount();
    for (const userId of [undefined, ['a', 'b']]) {
      jest.clearAllMocks();
      mockParams.userId = userId;
      mockUsePersonCard.mockReturnValue({ query: { status: 'notFound' }, retry: jest.fn() });
      await renderWithI18n(<BlockRoute />);
      expect(mockUsePersonCard).toHaveBeenCalledWith('');
      expect(mockUseBlockEffects).toHaveBeenCalledWith('');
      await screen.unmount();
    }
  });

  it('shows the loading rows while the member is read, and Try again when that read fails', async () => {
    const retry = jest.fn();
    mockUsePersonCard.mockReturnValue({ query: { status: 'loading' }, retry });
    await renderWithI18n(<BlockRoute />);
    expect(screen.getByTestId('block-loading')).toBeOnTheScreen();
    await screen.unmount();
    mockUsePersonCard.mockReturnValue({
      query: { status: 'error', error: { code: 'unknown', params: {} }, retrying: false },
      retry,
    });
    await renderWithI18n(<BlockRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

// 07 §9: the stack draws no header, so these pages carry their own way out, as M35 does.
describe.each([
  ['loading', { status: 'loading' }],
  ['failed', { status: 'error', error: { code: 'unknown', params: {} }, retrying: false }],
] as const)('BlockRoute while %s', (_name, query) => {
  it('can be closed', async () => {
    mockUsePersonCard.mockReturnValue({ query, retry: jest.fn() });
    await renderWithI18n(<BlockRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});
