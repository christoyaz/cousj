// The sign-out of a tab whose Auth server fails (06 §4.4; AuthProvider: "the tab forgets the session whatever the
// server said"), with the real supabase-js: no session may be left to act with or to refresh.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createConsoleClient, type ConsoleClient } from '../api/client';
import { AuthProvider, useAuth, type AuthContextValue } from './AuthProvider';
import { AUTH_STORAGE_KEY, createConsoleAuthStorage } from './consoleAuthStorage';

const b64 = (v: object) =>
  btoa(JSON.stringify(v)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const exp = Math.floor(Date.now() / 1000) + 3600;
const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-00000000a0d1', exp, aal: 'aal2' })}.c2ln`;
const answer = {
  access_token: token,
  refresh_token: 'refresh-placeholder',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: exp,
  user: { id: '00000000-0000-4000-8000-00000000a0d1', aud: 'authenticated', app_metadata: {} },
};

let auth: AuthContextValue;
function Probe() {
  const value = useAuth();
  useEffect(() => {
    auth = value;
  });
  return null;
}
let client: ConsoleClient;
beforeEach(() => {
  window.sessionStorage.clear();
});
afterEach(async () => {
  cleanup();
  await client.auth.stopAutoRefresh();
  vi.unstubAllGlobals();
});

const ok = () => Promise.resolve(new Response(null, { status: 204 }));
const hang = () => new Promise<Response>(() => undefined);
const dead = () => Promise.reject(new TypeError('Failed to fetch'));

// [name, the logout call, the refresh call, has the access token run out (a computer that slept over an hour)]
it.each([
  ['the server answers (control)', ok, ok, false],
  ['the sign-out call never answers', hang, ok, false],
  ['the token ran out and the network is down', dead, dead, true],
])(
  'forgets the session at sign-out when %s',
  async (_name, logout, refresh, late) => {
    let down = true;
    const sent: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.includes('/logout')) return logout();
        if (url.includes('grant_type=refresh_token'))
          return down ? refresh() : Promise.resolve(Response.json(answer));
        if (url.includes('/rest/')) {
          sent.push(new Headers(init?.headers).get('authorization') ?? '');
          return Promise.resolve(Response.json({}));
        }
        return Promise.resolve(Response.json(answer));
      }),
    );
    const storage = createConsoleAuthStorage();
    client = createConsoleClient(
      { apiUrl: 'http://127.0.0.1:54321', publishableKey: 'sb_publishable_x' },
      storage,
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider client={client} storage={storage}>
          <Probe />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await client.auth.signInWithOAuth({
      provider: 'keycloak',
      options: { skipBrowserRedirect: true },
    });
    await act(async () => {
      expect(await auth.completeSignIn('code')).toBe('signed_in');
    });
    if (late) {
      const kept = JSON.parse(storage.getItem(AUTH_STORAGE_KEY) ?? '{}') as object;
      storage.setItem(
        AUTH_STORAGE_KEY,
        JSON.stringify({ ...kept, expires_at: Math.floor(Date.now() / 1000) - 60 }),
      );
    }
    // Up to 40 s of supabase-js refresh retries, or 12 s of a call that never answers (the staff calls stop at 10 s).
    await act(async () => {
      await Promise.race([
        auth.endLocal(),
        new Promise((r) => {
          setTimeout(r, late ? 40_000 : 12_000);
        }),
      ]);
    });
    down = false; // the network is back
    expect(storage.getItem(AUTH_STORAGE_KEY)).toBeNull();
    await Promise.race([
      client.rpc('admin_whoami'),
      new Promise((r) => {
        setTimeout(r, 1000);
      }),
    ]);
    // soft: the kept session, and a call still made as the staff member after the sign-out
    expect(sent).not.toContain(`Bearer ${token}`);
  },
  60_000,
);
