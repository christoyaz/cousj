// M15 wired (05 M15; decisions log, B26): the Profile tab reads useMyProfile and draws ProfileScreen under
// B25's large title, the loading placeholder of 05 §4.1 S-LOAD or S-ERR with Try again while it has none.
// Edit profile and the rows open the paths of 05 §3.2; Sign out asks in a ConfirmSheet first (Q85) and then
// signs out on this phone only and goes to the index, where the boot gate decides. Real routing under a test
// stack; the hook and the sign-out are fakes. Fictitious personas only.
import type { MyProfile } from '@cousj/schemas';
import { act, cleanup, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import { isHiddenFromAccessibility } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { nativeHeader } from '../../../test/native-header';
import { TestRootLayout } from '../../../test/TestRootLayout';
import { TabStack } from '../../shell';
import type { MyProfileQuery, MyProfileState } from '../queries';
import { ProfileTab } from '../screens/ProfileTab';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const mockRetry = jest.fn();
let mockState: MyProfileState = { kind: 'loading' };
jest.mock('../queries', () => ({
  useMyProfile: (): MyProfileQuery => ({ state: mockState, retry: mockRetry }),
}));

let mockCars: { status: 'off' | 'ready'; cars?: never[] } = { status: 'off' };
jest.mock('../../vehicles', () => ({ useMyVehicles: () => ({ state: mockCars }) }));
let mockRatings = false;
let mockRatingsStatus: 'ready' | 'loading' | 'error' = 'ready';
jest.mock('../../ratings/useRatingSummary', () => ({
  useRatingSummary: () => ({
    query:
      mockRatingsStatus === 'ready'
        ? { status: 'ready', summary: { on: mockRatings } }
        : { status: mockRatingsStatus },
    refetch: jest.fn(),
  }),
}));
let mockImpact: { co2G?: number | null } | null = null;
jest.mock('../../impact/queries', () => ({ useImpactRow: () => mockImpact }));

jest.mock('../../home/home-queries', () => ({ useHomeBell: () => 2 }));
let mockSignOut = jest.fn<Promise<void>, []>();
let mockWallet: { balanceMinor: number } | null = null;
jest.mock('../../wallet/queries', () => ({ useWalletRow: () => mockWallet }));
jest.mock('../../restricted', () => ({ signOutHere: () => mockSignOut() }));

const MAYA: MyProfile = {
  id: '5b000000-0000-4000-8000-000000000001',
  firstName: 'Maya',
  lastName: 'Khoury',
  email: 'maya.khoury@net.demo.usj.test',
  verified: true,
  faculty: { code: 'FTEST', name: 'Faculty of Testing' },
  homeCampusId: null,
  isDemo: false,
  hasPhoto: false,
};

function Stub() {
  return null;
}
const ROUTES = {
  _layout: TestRootLayout,
  index: Stub,
  'x/_layout': TabStack,
  'x/index': ProfileTab,
  'profile/edit': Stub,
  'profile/blocked': Stub,
  'profile/impact': Stub,
  wallet: Stub,
  'profile/reports': Stub,
  'profile/vehicles': Stub,
  'profile/ratings': Stub,
  notifications: Stub,
  privacy: Stub,
  settings: Stub,
  help: Stub,
  'legal/charter': Stub,
};

async function open() {
  const rendered = renderRouter(ROUTES, { initialUrl: '/x' });
  await Promise.resolve(rendered);
  // The helpers sit on the promise, not on what it resolves to: hand back one that reads the path.
  return { getPathname: () => rendered.getPathname() };
}

beforeEach(() => {
  mockWallet = null;
  jest.clearAllMocks();
  jest.replaceProperty(Platform, 'OS', 'android');
  mockSignOut = jest.fn(() => Promise.resolve());
  mockState = { kind: 'ready', profile: MAYA };
  mockCars = { status: 'off' };
  mockRatings = false;
  mockRatingsStatus = 'ready';
  mockImpact = null;
});
afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("ProfileTab: M15 with the member's own profile", () => {
  it('shows the profile it reads under the title "Profile": the name read with Verified, the faculty', async () => {
    await open();
    expect(nativeHeader('Profile')).toBeDefined();
    expect(screen.getByLabelText('Maya Khoury, Verified')).toBeOnTheScreen();
    expect(screen.getByText('Faculty of Testing')).toBeOnTheScreen();
    expect(screen.queryByText(/maya\.khoury@/u)).toBeNull();
  });

  it('holds the bell in its header, which opens the notifications (M15 board)', async () => {
    const view = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Notifications, 2 unread' }));
    expect(view.getPathname()).toBe('/notifications');
  });

  it('shows no Verified and no faculty line when the profile has neither', async () => {
    mockState = { kind: 'ready', profile: { ...MAYA, verified: false, faculty: null } };
    await open();
    expect(screen.getByLabelText('Maya Khoury')).toBeOnTheScreen();
    expect(screen.queryByText('Faculty of Testing')).toBeNull();
  });

  it('while loading: the profile placeholder, said "Loading Profile", under the same title', async () => {
    jest.useFakeTimers();
    mockState = { kind: 'loading' };
    await open();
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
    });
    expect(nativeHeader('Profile')).toBeDefined();
    expect(screen.getByTestId('profile-loading')).toBeOnTheScreen();
    expect(screen.getByLabelText('Loading Profile', { includeHiddenElements: true })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Edit profile' })).toBeNull();
  });

  it('a failed read is S-ERR with its line, and Try again reads again', async () => {
    mockState = { kind: 'error', error: { code: 'network', params: {} }, retrying: false };
    await open();
    expect(screen.getByText('No connection. Check your network and try again.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRetry).toHaveBeenCalledTimes(1);
  });

  it('a failed read has Get help, which opens M67 (B26)', async () => {
    mockState = { kind: 'error', error: { code: 'network', params: {} }, retrying: false };
    const rendered = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(rendered.getPathname()).toBe('/help');
  });

  it('while Try again runs it is busy', async () => {
    mockState = { kind: 'error', error: { code: 'timeout', params: {} }, retrying: true };
    await open();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeBusy();
  });

  it('Edit profile opens M44', async () => {
    const rendered = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Edit profile' }));
    expect(rendered.getPathname()).toBe('/profile/edit');
  });

  it.each([
    ['Privacy centre', '/privacy'],
    ['Blocked members', '/profile/blocked'],
    ['My reports', '/profile/reports'],
    ['Settings', '/settings'],
    ['Help & contact', '/help'],
    ['Community charter', '/legal/charter'],
  ])('the %s row opens %s (05 §3.2)', async (name, path) => {
    const rendered = await open();
    await fireEvent.press(screen.getByRole('button', { name }));
    expect(rendered.getPathname()).toBe(path);
  });
});

describe('ProfileTab: Sign out (Q85)', () => {
  it('asks first: the sheet names the consequence and nothing is signed out yet', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByRole('header', { name: 'Sign out of CoUSJ?' })).toBeOnTheScreen();
    expect(
      screen.getByText("You'll need to sign in with your USJ account to use CoUSJ again."),
    ).toBeOnTheScreen();
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('hides the profile behind the sheet from the screen reader while it is open, and no longer after', async () => {
    await open();
    const hidden = { includeHiddenElements: true } as const;
    expect(isHiddenFromAccessibility(screen.getByTestId('profile', hidden))).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(isHiddenFromAccessibility(screen.getByTestId('profile', hidden))).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(isHiddenFromAccessibility(screen.getByTestId('profile', hidden))).toBe(false);
  });

  it('Cancel closes the sheet and signs nothing out', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('header', { name: 'Sign out of CoUSJ?' })).toBeNull();
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('confirming signs out on this phone, then goes to the index; the button is busy meanwhile', async () => {
    let done: () => void = () => undefined;
    mockSignOut = jest.fn(() => new Promise<void>((resolve) => (done = resolve)));
    const rendered = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    const sheet = screen.getByTestId('sign-out-sheet');
    await fireEvent.press(within(sheet).getByRole('button', { name: 'Sign out' }));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(within(sheet).getByRole('button', { name: 'Sign out' })).toBeBusy();
    expect(rendered.getPathname()).toBe('/x');
    await act(() => {
      done();
      return Promise.resolve();
    });
    expect(rendered.getPathname()).toBe('/');
  });

  it('has no ratings row while the extra is off (X4)', async () => {
    await open();
    expect(screen.queryByRole('button', { name: 'Ratings & reliability' })).toBeNull();
  });

  it.each(['loading', 'error'] as const)('has no ratings row on a %s read', async (status) => {
    mockRatingsStatus = status;
    await open();
    expect(screen.queryByRole('button', { name: 'Ratings & reliability' })).toBeNull();
  });

  it('with the extra on, the Ratings & reliability row opens M49', async () => {
    mockRatings = true;
    const rendered = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Ratings & reliability' }));
    expect(rendered.getPathname()).toBe('/profile/ratings');
  });
});

describe('ProfileTab: My cars (X1)', () => {
  it('has no My cars row while the extra is off', async () => {
    await open();
    expect(screen.queryByRole('button', { name: 'My cars' })).toBeNull();
  });

  it('opens M46 from the row once the cars can be read', async () => {
    mockCars = { status: 'ready', cars: [] };
    const { getPathname } = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'My cars' }));
    expect(getPathname()).toBe('/profile/vehicles');
  });
});

describe('ProfileTab: "Your impact" (S0-130, X3)', () => {
  it('no row without features.impact', async () => {
    await open();
    expect(screen.queryByRole('button', { name: /Your impact/u })).toBeNull();
  });

  it('with it, the row opens M15b', async () => {
    mockImpact = { co2G: 7_300 };
    const rendered = await open();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Your impact, About 7.3 kg CO₂ saved' }),
    );
    expect(rendered.getPathname()).toBe('/profile/impact');
  });
});

describe("ProfileTab: the test wallet's row (X6)", () => {
  it('has no Wallet row without a test wallet', async () => {
    await open();
    expect(screen.queryByRole('button', { name: /Wallet/u })).toBeNull();
  });

  it('with one, the row opens M51', async () => {
    mockWallet = { balanceMinor: 2_000 };
    const rendered = await open();
    await fireEvent.press(screen.getByRole('button', { name: /Wallet.*\$20\.00 \(test\)/u }));
    expect(rendered.getPathname()).toBe('/wallet');
  });
});
