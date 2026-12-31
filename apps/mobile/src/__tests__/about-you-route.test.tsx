// The About you route file (05 §3.2: `(onboarding)/about-you.tsx`, M06b; B24): expo-router's SDK 57 helper
// renders the real route file, which only re-exports the feature's screen. The reads are a fake client.
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import AboutYou from '../app/(onboarding)/about-you';
import { TestRootLayout } from '../test/TestRootLayout';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// The boot gate (about-you-required.test.ts, AboutYouRoute.test.tsx): the member is in the app.
jest.mock('../features/boot', () => ({
  useBoot: () => ({ state: { kind: 'active', offline: false }, retry: jest.fn() }),
}));
const answer = (data: unknown) => Promise.resolve({ data, error: null, status: 200 });
const mockRpc = jest.fn((name: string) => ({
  abortSignal: () =>
    answer(
      name === 'get_my_profile'
        ? {
            id: '5b000000-0000-4000-8000-000000000001',
            first_name: 'Yara',
            last_name: 'Rizk',
            email: 'yara.rizk@net.demo.usj.test',
            verified: false,
            faculty: null,
            home_campus_id: null,
            is_demo: false,
          }
        : [{ code: 'FTEST', name: 'Faculty of Testing', kind: 'faculty', campus_id: null }],
    ),
}));
jest.mock('../lib/supabase', () => ({
  getSupabase: () => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      order: () => chain,
      abortSignal: () => answer([]),
    };
    return { rpc: (name: string) => mockRpc(name), from: () => chain };
  },
}));

function Home() {
  return null;
}

describe('the About you route (05 §3.2, M06b; B24)', () => {
  it("'/about-you' opens the page for a member who still has to choose", async () => {
    const rendered = renderRouter(
      { _layout: TestRootLayout, index: Home, '(onboarding)/about-you': AboutYou },
      { initialUrl: '/about-you' },
    );
    await Promise.resolve(rendered);
    expect(await screen.findByRole('header', { name: 'About you' })).toBeOnTheScreen();
    await fireEvent.press(await screen.findByTestId('about-you-faculty-field'));
    expect(screen.getByRole('radio', { name: 'Faculty of Testing' })).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/about-you');
  });
});
