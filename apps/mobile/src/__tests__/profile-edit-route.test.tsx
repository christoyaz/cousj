// The Edit profile route file (05 §3.2: `(app)/profile/edit.tsx`, M44; B26): expo-router's SDK 57 helper
// renders the real route file, which only re-exports the feature's screen. The two reads are a fake client.
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import EditProfile from '../app/(app)/profile/edit';
import { TestRootLayout } from '../test/TestRootLayout';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const mockRpc = jest.fn<{ abortSignal: () => Promise<unknown> }, [string, unknown]>();
jest.mock('../lib/supabase', () => ({
  getSupabase: () => ({ rpc: (name: string, args: unknown) => mockRpc(name, args) }),
}));

const PROFILE = {
  id: '5b000000-0000-4000-8000-000000000001',
  first_name: 'Maya',
  last_name: 'Khoury',
  email: 'maya.khoury@net.demo.usj.test',
  verified: false,
  faculty: null,
  home_campus_id: null,
  is_demo: false,
};

function Home() {
  return null;
}
const ROUTES = {
  _layout: TestRootLayout,
  index: Home,
  '(app)/profile/edit': EditProfile,
};

describe('the Edit profile route (05 §3.2, M44; B26)', () => {
  it('/profile/edit reads the profile and the faculties and shows the form', async () => {
    mockRpc.mockImplementation((name: string) => ({
      abortSignal: () =>
        Promise.resolve({
          data:
            name === 'get_my_profile'
              ? PROFILE
              : [{ code: 'FTEST', name: 'Faculty of Testing', kind: 'faculty', campus_id: null }],
          error: null,
          status: 200,
        }),
    }));
    const rendered = renderRouter(ROUTES, { initialUrl: '/profile/edit' });
    await Promise.resolve(rendered);
    expect(await screen.findByLabelText('Full name, Maya Khoury')).toBeOnTheScreen();
    await fireEvent.press(await screen.findByTestId('profile-edit-faculty-field'));
    expect(screen.getByRole('radio', { name: 'Faculty of Testing' })).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/profile/edit');
  });
});
