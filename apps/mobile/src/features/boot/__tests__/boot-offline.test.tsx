// A cold start with no network (05 M01 States, §9.1; B24): the real auth-js client under the real BootProvider,
// with the app's own connection watch (lib/connection.ts), wired as getSupabase() wires it. The app was used
// before, so the account_state_cache says "active". With an expired access token auth-js retries the refresh for
// longer than the boot's 10 s, so getSession() has not answered by then. Fictitious data; real clock (about 12 s).
import { act } from '@testing-library/react-native';
import { resetConnection, startConnectionWatch, watchFetch } from '../../../lib/connection';
import { createSupabase, SESSION_STORAGE_KEY } from '../../../lib/supabase';
import { renderWithI18n } from '../../../test/render';
import { BootProvider, useBoot, type BootState } from '..';
import { memoryStore } from './boot-fakes';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../../lib/buildInfo', () => ({ getBuildInfo: () => ({ version: '1.0.0' }) }));

/** GoTrue's refusal of a refresh token it does not know. */
const REFUSED = JSON.stringify({
  code: 400,
  error_code: 'refresh_token_not_found',
  msg: 'fixture',
});

let seen: (BootState | null)[] = [];
function Probe() {
  seen.push(useBoot().state);
  return null;
}
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const flush = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));

/** Boots with a stored session whose access token ends `expiresIn` seconds from now; the first state it gives. */
async function coldStartOffline(expiresIn: number) {
  seen = [];
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: 'u', iat: now + expiresIn - 3600, exp: now + expiresIn };
  const session = {
    access_token: [part({ alg: 'ES256', typ: 'JWT' }), part(claims), 'signature'].join('.'),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + expiresIn,
    refresh_token: 'fictitious',
    user: { id: 'u', aud: 'authenticated' },
  };
  const kept = new Map([[SESSION_STORAGE_KEY, JSON.stringify(session)]]);
  const storage = {
    getItem: (key: string) => Promise.resolve(kept.get(key) ?? null),
    setItem: (key: string, value: string) => Promise.resolve(void kept.set(key, value)),
    removeItem: (key: string) => Promise.resolve(void kept.delete(key)),
  };
  const { map, store } = memoryStore({
    status: 'active',
    onboarded: true,
    driver_attested: false,
    checked_at: '2026-12-20T10:00:00.000Z',
  });
  let network = false;
  const client = createSupabase(
    {
      supabaseUrl: 'http://api.127.0.0.1.sslip.io:54321',
      supabasePublishableKey: 'sb_publishable_0000000000000000',
    },
    {
      storage,
      fetch: watchFetch(() =>
        network
          ? Promise.resolve(new Response(REFUSED, { status: 400 }))
          : Promise.reject(new TypeError('Network request failed')),
      ),
    },
  );
  const watch = startConnectionWatch({
    probe: () => Promise.resolve(false),
    appState: { addEventListener: () => ({ remove: () => undefined }) },
  });
  const from = Date.now();
  const view = await renderWithI18n(
    <BootProvider client={client} cache={store}>
      <Probe />
    </BootProvider>,
  );
  while (Date.now() - from < 14_000 && (seen.at(-1) ?? null) === null) await flush(100);
  const first = seen.at(-1);
  await client.auth.stopAutoRefresh();
  await view.unmount();
  watch.remove();
  resetConnection();
  // Nothing was lost: the session and the cache are both still there.
  expect([kept.has(SESSION_STORAGE_KEY), map.has('account_state_cache')]).toEqual([true, true]);
  // The server answers again, so auth-js ends its retries here and not after the test.
  network = true;
  await client.auth.getSession();
  return first;
}

it('with an access token still valid, the app opens offline', async () => {
  expect(await coldStartOffline(3000)).toEqual({ kind: 'active', offline: true });
}, 30_000);

it('two hours after the last use, the app opens offline too (05 M01 States, §9.1)', async () => {
  expect(await coldStartOffline(-7200)).toEqual({ kind: 'active', offline: true });
}, 30_000);
