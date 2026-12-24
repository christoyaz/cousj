import { createServer, type Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { loginPageFor, outsiderVerdict, signIn } from './realtime-outsider.ts';
import { targetOf } from './target.ts';

const refused = 'CHANNEL_ERROR: Unauthorized: You do not have permissions to read from this topic';
const good = {
  own: 'SUBSCRIBED',
  outsider: refused,
  anonymous: refused,
  open: 'CHANNEL_ERROR: PrivateOnly: private channels only',
};

describe('the outsider check’s verdict (PT-RT-01, the user: topic)', () => {
  it('passes when the owner joins and everyone else is refused', () => {
    expect(outsiderVerdict(good)).toEqual([]);
  });

  it.each([
    ['own', refused],
    ['outsider', 'SUBSCRIBED'],
    ['anonymous', 'SUBSCRIBED'],
    ['open', 'SUBSCRIBED'],
    // A time-out or a network fault is not a refusal: it proves nothing.
    ['outsider', 'TIMED_OUT: '],
    ['anonymous', 'CHANNEL_ERROR: socket closed'],
    ['open', 'TIMED_OUT: '],
  ] as const)('fails when %s answers %s', (name, answer) => {
    expect(outsiderVerdict({ ...good, [name]: answer })).toHaveLength(1);
  });
});

describe('where a persona’s password may be typed', () => {
  const staging = targetOf('https://api.cousj-staging.duckdns.org');

  it('accepts our identity provider', () => {
    const url = 'https://idp.cousj-staging.duckdns.org/realms/usj-dev/protocol/openid-connect/auth';
    expect(loginPageFor(staging, url)).toBe(url);
    const local = 'http://127.0.0.1:8080/realms/usj-dev/x';
    expect(loginPageFor(targetOf('http://127.0.0.1:54321'), local)).toBe(local);
  });

  it('accepts the sslip.io host of the local stack, for the local stack only', () => {
    const url = 'http://192.168.1.10.sslip.io:8080/realms/usj-dev/x';
    expect(loginPageFor(targetOf('http://127.0.0.1:54321'), url)).toBe(url);
    expect(() => loginPageFor(staging, url)).toThrow(/refusing/);
  });

  it.each([
    'https://login.microsoftonline.com/common/oauth2',
    'http://idp.cousj-staging.duckdns.org/realms/usj-dev',
    'https://idp.cousj-staging.duckdns.org.example.com/x',
    '',
  ])('refuses %s', (url) => {
    expect(() => loginPageFor(staging, url)).toThrow(/refusing/);
  });
});

describe('the sign-in, against a stand-in GoTrue and Keycloak', () => {
  let server: Server | undefined;
  afterEach(async () => {
    await new Promise((done) => {
      if (server === undefined) done(undefined);
      else server.close(done);
    });
    server = undefined;
  });

  /** One server plays both; `change` breaks one step. Returns the API origin and the passwords it got. */
  async function stack(change: {
    loginHost?: string;
    form?: string;
    code?: boolean;
    token?: number;
  }) {
    const typed: string[] = [];
    let origin = '';
    server = createServer((request, response) => {
      const url = new URL(request.url ?? '/', origin);
      let body = '';
      request.on('data', (chunk: Buffer) => (body += chunk.toString()));
      request.on('end', () => {
        const go = (location: string) => {
          response.writeHead(302, { location });
          response.end();
        };
        if (url.pathname === '/auth/v1/authorize') go(`${change.loginHost ?? origin}/login`);
        else if (url.pathname === '/login') {
          response.end(
            change.form ?? `<form id="kc-form-login" action="${origin}/do?a=1&amp;b=2">`,
          );
        } else if (url.pathname === '/do') {
          typed.push(new URLSearchParams(body).get('username') ?? '');
          go(`${origin}/back`);
        } else if (url.pathname === '/back') {
          go(
            change.code === false
              ? 'cousj-dev://auth/callback'
              : 'cousj-dev://auth/callback?code=c',
          );
        } else {
          response.writeHead(change.token ?? 200, { 'content-type': 'application/json' });
          response.end(JSON.stringify({ access_token: 'a', refresh_token: 'r' }));
        }
      });
    });
    await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done));
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    origin = `http://127.0.0.1:${String(port)}`;
    return { target: targetOf(origin), typed };
  }

  it('exchanges the code for a session', async () => {
    const { target, typed } = await stack({});
    await expect(signIn(target, 'k', 'karim.haddad')).resolves.toEqual({
      access_token: 'a',
      refresh_token: 'r',
    });
    expect(typed).toEqual(['karim.haddad']);
  });

  it('types no password when GoTrue sends it elsewhere', async () => {
    const { target, typed } = await stack({ loginHost: 'https://login.example.com' });
    await expect(signIn(target, 'k', 'karim.haddad')).rejects.toThrow(/refusing/);
    expect(typed).toEqual([]);
  });

  it.each([
    [{ form: '<p>no form</p>' }, /no login form/],
    [{ code: false }, /no code/],
    [{ token: 400 }, /code exchange failed \(400\)/],
  ])('says what failed: %j', async (change, message) => {
    const { target } = await stack(change);
    await expect(signIn(target, 'k', 'karim.haddad')).rejects.toThrow(message);
  });
});
