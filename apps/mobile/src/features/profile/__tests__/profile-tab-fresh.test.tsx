// M15 wired (05 M15; decisions log, B26): the Profile tab reads useMyProfile and draws ProfileScreen under
// B25's large title, the loading placeholder of 05 §4.1 S-LOAD or S-ERR with Try again while it has none.
// Edit profile and the rows open the paths of 05 §3.2; Sign out asks in a ConfirmSheet first (Q85) and then
// signs out on this phone only and goes to the index, where the boot gate decides. Real routing under a test
// stack; the hook and the sign-out are fakes. Fictitious personas only.
import { act, cleanup, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { AppState, Platform } from 'react-native';
import { router } from 'expo-router';
import { TestRootLayout } from '../../../test/TestRootLayout';
import { TabStack } from '../../shell';
import { ProfileTab } from '../screens/ProfileTab';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const mockRpc = jest.fn<Promise<unknown>, [string]>();
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string) => ({ abortSignal: () => mockRpc(name) }),
  }),
}));

let mockSignOut = jest.fn<Promise<void>, []>();
jest.mock('../../restricted', () => ({ signOutHere: () => mockSignOut() }));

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
  'profile/reports': Stub,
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
  jest.clearAllMocks();
  jest.replaceProperty(Platform, 'OS', 'android');
  mockSignOut = jest.fn(() => Promise.resolve());
});
afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const row = (verified: boolean) => ({
  id: '5b000000-0000-4000-8000-000000000001',
  first_name: 'Jad',
  last_name: 'Tannous',
  email: 'jad.tannous@net.demo.usj.test',
  verified,
  faculty: null,
  home_campus_id: null,
  is_demo: false,
});
const answer = (verified: boolean) => ({ data: row(verified), error: null, status: 200 });

describe('second check of 24 Dec: M15', () => {
  it('shows Verified after the first ride, on coming back to Profile later', async () => {
    mockRpc.mockResolvedValue(answer(false));
    await open();
    expect(await screen.findByLabelText('Jad Tannous')).toBeOnTheScreen();
    // The first ride completes: the server now says verified.
    mockRpc.mockResolvedValue(answer(true));
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 6 * 60_000);
    await act(async () => {
      router.push('/settings');
      await Promise.resolve();
    });
    await act(async () => {
      router.back();
      await Promise.resolve();
    });
    await act(async () => Promise.resolve());
    clock.mockRestore();
    expect(screen.queryByLabelText('Jad Tannous, Verified')).not.toBeNull();
  });

  it('shows it on return to the app after the 5 minutes of 05 §7.2', async () => {
    const heard: ((s: string) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _: string,
      f: (s: string) => void,
    ) => {
      heard.push(f);
      return { remove: () => undefined };
    }) as never);
    mockRpc.mockResolvedValue(answer(false));
    await open();
    expect(await screen.findByLabelText('Jad Tannous')).toBeOnTheScreen();
    mockRpc.mockResolvedValue(answer(true));
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 6 * 60_000);
    await act(async () => {
      for (const f of heard) f('background');
      for (const f of heard) f('active');
      await Promise.resolve();
    });
    clock.mockRestore();
    expect(screen.queryByLabelText('Jad Tannous, Verified')).not.toBeNull();
  });

  it('control: one tap on Edit profile, one Back returns to Profile', async () => {
    mockRpc.mockResolvedValue(answer(false));
    const app = await open();
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit profile' }));
    expect(app.getPathname()).toBe('/profile/edit');
    await act(async () => {
      router.back();
      await Promise.resolve();
    });
    expect(app.getPathname()).toBe('/x');
  });

  it('a double tap on Edit profile opens it once: one Back returns to Profile', async () => {
    mockRpc.mockResolvedValue(answer(false));
    const app = await open();
    const edit = await screen.findByRole('button', { name: 'Edit profile' });
    await act(async () => {
      void fireEvent.press(edit);
      void fireEvent.press(edit);
      await Promise.resolve();
    });
    expect(app.getPathname()).toBe('/profile/edit');
    await act(async () => {
      router.back();
      await Promise.resolve();
    });
    expect(app.getPathname()).toBe('/x');
  });
});
