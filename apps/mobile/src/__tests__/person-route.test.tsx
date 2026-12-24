// The person card's route file (05 §3.2: `(app)/person/[userId].tsx`, M35; B26): expo-router's SDK 57 helper
// renders the real route file, which only re-exports the feature's screen. `/person/<id>` resolves the same
// from every state. The card's read is a fake client; the card is a fixture persona.
import { renderRouter, screen } from 'expo-router/testing-library';
import Person from '../app/(app)/person/[userId]';
import { TestRootLayout } from '../test/TestRootLayout';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const MAYA_ID = '5b000000-0000-4000-8000-000000000001';
const mockRpc = jest.fn<{ abortSignal: () => Promise<unknown> }, [string, unknown]>();
jest.mock('../lib/supabase', () => ({
  getSupabase: () => ({ rpc: (name: string, args: unknown) => mockRpc(name, args) }),
}));

function Home() {
  return null;
}
const ROUTES = {
  _layout: TestRootLayout,
  index: Home,
  '(app)/person/[userId]': Person,
};

describe('the person card route (05 §3.2, M35; B26)', () => {
  it('/person/<id> reads get_person_card for that id and shows the member', async () => {
    mockRpc.mockReturnValue({
      abortSignal: () =>
        Promise.resolve({
          data: {
            id: MAYA_ID,
            first_name: 'Maya',
            last_name: 'Khoury',
            verified: true,
            faculty: null,
            is_demo: false,
          },
          error: null,
          status: 200,
        }),
    });
    const rendered = renderRouter(ROUTES, { initialUrl: `/person/${MAYA_ID}` });
    await Promise.resolve(rendered);
    expect(await screen.findByText('Maya Khoury')).toBeOnTheScreen();
    expect(mockRpc).toHaveBeenCalledWith('get_person_card', { p_user_id: MAYA_ID });
    expect(rendered.getPathname()).toBe(`/person/${MAYA_ID}`);
  });

  it('PT-XSS-01: a name carrying markup shows as the text it is', async () => {
    const name = '<img src=x onerror=alert(1)>';
    mockRpc.mockReturnValue({
      abortSignal: () =>
        Promise.resolve({
          data: {
            id: MAYA_ID,
            first_name: name,
            last_name: '<b>Khoury</b>',
            verified: false,
            faculty: null,
            is_demo: false,
          },
          error: null,
          status: 200,
        }),
    });
    const rendered = renderRouter(ROUTES, { initialUrl: `/person/${MAYA_ID}` });
    await Promise.resolve(rendered);
    expect(await screen.findByText(`${name} <b>Khoury</b>`)).toBeOnTheScreen();
  });
});
