// 05 §10.2 step 3 ("Granted -> ... register_push_token") for a member who turns notifications on in the phone's
// settings (M64's row, step 4's Open settings) and comes back to the running app.
import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { createPushRegistrar, type PushPermission, type PushPort } from '../../../lib/push';
import { usePushRegistration } from '../usePushRegistration';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../../lib/push-native', () => ({ appPushRegistrar: () => undefined }));

async function run(atBoot: PushPermission['status']) {
  const listeners: ((state: string) => void)[] = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _type: string,
    listener: (state: string) => void,
  ) => {
    listeners.push(listener);
    return { remove: jest.fn() };
  }) as never);
  let status = atBoot;
  const port: PushPort = {
    setChannel: () => Promise.resolve(),
    getPermission: () => Promise.resolve({ status, canAskAgain: false }),
    requestPermission: () => Promise.resolve({ status, canAskAgain: false }),
    getToken: () => Promise.resolve('ExponentPushToken[fixture-0001]'),
    onTokenChange: () => ({ remove: () => undefined }),
  };
  const calls: string[] = [];
  const client = {
    rpc: (name: string) => ({
      abortSignal: () => {
        calls.push(name);
        return Promise.resolve({ data: { registered: true }, error: null, status: 200 });
      },
    }),
  };
  const registrar = createPushRegistrar({
    port,
    client,
    platform: 'android',
    appVersion: '1.0.0',
    projectId: 'project-fixture',
  });
  await renderHook(() => usePushRegistration({ active: true, registrar }));
  const settle = () =>
    act(async () => {
      for (let i = 0; i < 40; i += 1) await Promise.resolve();
    });
  await settle();
  const boot = [...calls];
  status = 'granted';
  await act(() => {
    for (const listener of listeners) listener('background');
    for (const listener of listeners) listener('active');
    return Promise.resolve();
  });
  await settle();
  return { boot, calls };
}
afterEach(() => jest.restoreAllMocks());

it('control: on at boot, the token is registered', async () => {
  expect((await run('granted')).boot).toEqual(['register_push_token']);
});
it('turned on in the phone settings: registered when the member comes back', async () => {
  const { boot, calls } = await run('denied');
  expect(boot).toEqual([]);
  expect(calls).toEqual(['register_push_token']);
});
