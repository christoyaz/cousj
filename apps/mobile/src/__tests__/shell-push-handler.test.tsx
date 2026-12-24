// The signed-in shell's push handler, on the real root and tabs layouts with the real push-native over a fake
// expo-notifications (B25): 05 §11 Handler, what a push does while the app is open.
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { AppState, Text } from 'react-native';
import TabsLayout from '../app/(app)/(tabs)/_layout';
import RootLayout from '../app/_layout';
import { fakeBootClient, online, present } from '../features/boot/__tests__/boot-fakes';

const USER = '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const mockSetHandler = jest.fn<undefined, [unknown]>();
jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 5, HIGH: 6 },
  DEFAULT_ACTION_IDENTIFIER: 'default',
  setNotificationHandler: (handler: unknown) => {
    mockSetHandler(handler);
  },
  setNotificationChannelAsync: () => Promise.resolve(null),
  getPermissionsAsync: () => Promise.resolve({ status: 'denied', canAskAgain: false }),
  addPushTokenListener: () => ({ remove: () => undefined }),
  addNotificationReceivedListener: () => ({ remove: () => undefined }),
  addNotificationResponseReceivedListener: () => ({ remove: () => undefined }),
  getLastNotificationResponse: () => null,
  clearLastNotificationResponse: () => undefined,
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../lib/buildInfo', () => ({
  getBuildInfo: () => ({ version: '1.0.0', build: '7', commit: 'abc1234', environment: 'test' }),
}));
let mockFake: ReturnType<typeof fakeBootClient>;
const mockBound: string[] = [];
const mockChannel = {
  on: (_type: string, filter: { event: string }) => {
    mockBound.push(filter.event);
    return mockChannel;
  },
  subscribe: () => mockChannel,
};
jest.mock('../lib/supabase', () => ({
  ...jest.requireActual<object>('../lib/supabase'),
  getSupabase: () =>
    Object.assign(mockFake.client, {
      channel: () => mockChannel,
      removeChannel: () => Promise.resolve('ok'),
    }),
}));
const Stub = (name: string) =>
  function StubPage() {
    return <Text>{name}</Text>;
  };
const ROUTES = {
  _layout: RootLayout,
  '(app)/(tabs)/_layout': TabsLayout,
  '(app)/(tabs)/index': Stub('home page'),
  '(app)/(tabs)/trips/index': Stub('trips page'),
  '(app)/(tabs)/requests/index': Stub('requests page'),
  '(app)/(tabs)/chats/index': Stub('chats page'),
  '(app)/(tabs)/profile/index': Stub('profile page'),
  '(auth)/welcome': Stub('welcome page'),
  restricted: Stub('restricted page'),
};
const session = {
  ...present,
  data: { session: { access_token: 'fake-access-token', user: { id: USER } } },
};
const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(500); // renderRouter's clock is fake
  });
const start = async () => {
  mockFake = fakeBootClient(session, online());
  await renderRouter(ROUTES, { initialUrl: '/' });
  await screen.findByText('home page');
  await settle();
  // control: the shell is on the member's topic
  expect(mockBound).toContain('notification.created');
};

it('sets the handler of 05 §11: in the list only while the app is open', async () => {
  await start();
  const handler = mockSetHandler.mock.calls[0]?.[0] as
    { handleNotification: () => Promise<object> } | undefined;
  const before = AppState.currentState;
  try {
    for (const [state, away] of [
      ['active', false],
      ['background', true],
    ] as const) {
      AppState.currentState = state;
      await expect(handler?.handleNotification()).resolves.toEqual({
        shouldShowBanner: away,
        shouldShowList: true,
        shouldPlaySound: away,
        shouldSetBadge: true,
      });
    }
  } finally {
    AppState.currentState = before;
  }
});
