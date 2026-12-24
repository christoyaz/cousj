// The outsider check (PT-RT-01, the user: topic; design 09 B16c: "a Realtime non-member gets 0 messages on
// staging"). Two fictitious personas sign in through Keycloak and GoTrue as the app does (PKCE). Karim joins
// their own user: topic; Maya, an anonymous client and a public join must each be refused. A refused join
// receives nothing. Delivery to the owner is not checked here: nothing outside the database can send
// (the int suite proves it locally). Run it only when a staging run is allowed.
// Usage: SUPABASE_PUBLISHABLE_KEY=<public key> node tools/staging/realtime-outsider.ts <api origin>
import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@cousj/api-client';
import { PERSONA_PASSWORD } from '../keycloak/realm.ts';
import { redirectFor, targetOf, type Target } from './target.ts';

const TIMEOUT_MS = 10_000;
const STAGING_IDP = 'idp.cousj-staging.duckdns.org';

export interface Answers {
  own: string;
  outsider: string;
  anonymous: string;
  open: string;
}

const REFUSED = {
  outsider: /^CHANNEL_ERROR: .*Unauthorized/,
  anonymous: /^CHANNEL_ERROR: .*Unauthorized/,
  open: /^CHANNEL_ERROR: PrivateOnly/,
} as const;

/** One line per join that did not answer as it must; a time-out is no refusal. */
export function outsiderVerdict(answers: Answers): string[] {
  const faults: string[] = [];
  if (answers.own !== 'SUBSCRIBED') faults.push(`own topic: ${answers.own}`);
  for (const name of ['outsider', 'anonymous', 'open'] as const) {
    if (!REFUSED[name].test(answers[name])) faults.push(`${name}: ${answers[name]}`);
  }
  return faults;
}

/** 127.0.0.1, localhost, or the stack's sslip.io name of a loopback or private address (01 §5.2.3). */
function localHost(hostname: string): boolean {
  if (hostname === '127.0.0.1' || hostname === 'localhost') return true;
  // One address and no other: with two, which one sslip.io answers is not ours to guess.
  const name = /^(?:(?:api|idp)\.)?((?:\d{1,3}\.){3}\d{1,3})\.sslip\.io$/;
  const address = name.exec(hostname)?.[1] ?? '';
  return /^(?:127|10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./.test(address);
}

function ours(target: Target, value: string, stagingHost: string): string {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  const ok =
    url !== undefined &&
    (target.local
      ? ['http:', 'https:'].includes(url.protocol) && localHost(url.hostname)
      : url.protocol === 'https:' && url.host === stagingHost);
  if (!ok) throw new Error('refusing: the sign-in leaves our own hosts');
  return value;
}

/** The login page GoTrue sent us to, if it is our identity provider: a password is typed nowhere else. */
export function loginPageFor(target: Target, location: string): string {
  return ours(target, location, STAGING_IDP);
}

/** Keycloak's way back, if it is our API: the code is carried nowhere else. */
export function callbackFor(target: Target, location: string): string {
  return ours(target, location, new URL(target.api).host);
}

// From here: live sign-ins and joins; realtime-outsider.int.test.ts runs them against the local stack.
function get(url: string): Promise<Response> {
  return fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
}

export async function signIn(target: Target, key: string, username: string) {
  const verifier = randomBytes(56).toString('hex');
  const query = new URLSearchParams({
    provider: 'keycloak',
    redirect_to: redirectFor(target),
    scopes: 'openid profile email',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 's256',
  });
  const start = await get(`${target.api}/auth/v1/authorize?${query.toString()}`);
  const notLimited = (response: Response): Response => {
    if (response.status === 429) {
      throw new Error(`${username}: rate limited at the edge, wait a minute and run again`);
    }
    return response;
  };
  notLimited(start);
  const page = notLimited(await get(loginPageFor(target, start.headers.get('location') ?? '')));
  const cookie = page.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  const action = /<form[^>]*id="kc-form-login"[^>]*action="([^"]+)"/.exec(await page.text())?.[1];
  if (action === undefined) throw new Error(`${username}: no login form`);
  const login = await fetch(loginPageFor(target, action.replaceAll('&amp;', '&')), {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie },
    body: new URLSearchParams({ username, password: PERSONA_PASSWORD, credentialId: '' }),
  });
  // Keycloak sends the browser back to GoTrue on the API, which redirects to the app with the code.
  const callback = notLimited(login).headers.get('location');
  if (callback === null) throw new Error(`${username}: the login was not accepted`);
  const back = notLimited(await get(callbackFor(target, callback)));
  const code = new URL(back.headers.get('location') ?? '').searchParams.get('code');
  if (code === null) throw new Error(`${username}: no code in the redirect`);
  const token = await fetch(`${target.api}/auth/v1/token?grant_type=pkce`, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { apikey: key, 'content-type': 'application/json' },
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
  if (!token.ok) throw new Error(`${username}: the code exchange failed (${String(token.status)})`);
  return (await token.json()) as { access_token: string; refresh_token: string };
}

function newClient(api: string, key: string) {
  return createClient(api, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

type Client = ReturnType<typeof newClient>;

function join(client: Client, topic: string, isPrivate = true): Promise<string> {
  const channel = client.channel(topic, { config: { private: isPrivate } });
  return new Promise((resolve) => {
    const done = (answer: string) => {
      clearTimeout(timer);
      void client.removeChannel(channel);
      resolve(answer);
    };
    const timer = setTimeout(() => {
      done('TIMED_OUT: no answer');
    }, TIMEOUT_MS);
    channel.subscribe((state, error) => {
      const status: string = state;
      if (status === 'SUBSCRIBED') done(status);
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        done(`${status}: ${error?.message ?? ''}`);
      }
    });
  });
}

export async function runOutsiderCheck(target: Target, key: string): Promise<Answers> {
  const client = () => newClient(target.api, key);
  const karim = client();
  const maya = client();
  const anonymous = client();
  try {
    for (const [supabase, username] of [
      [karim, 'karim.haddad'],
      [maya, 'maya.khoury'],
    ] as const) {
      const { error } = await supabase.auth.setSession(await signIn(target, key, username));
      if (error !== null) throw new Error(`${username}: ${error.name}`);
    }
    const id = (await karim.auth.getSession()).data.session?.user.id ?? '';
    const topic = `user:${id}`;
    return {
      own: await join(karim, topic),
      outsider: await join(maya, topic),
      anonymous: await join(anonymous, topic),
      open: await join(client(), topic, false),
    };
  } finally {
    await Promise.all([karim, maya, anonymous].map((c) => c.removeAllChannels()));
  }
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'] ?? '';
  if (key === '') throw new Error('set SUPABASE_PUBLISHABLE_KEY (the public key of that stack)');
  const faults = outsiderVerdict(await runOutsiderCheck(targetOf(process.argv[2] ?? ''), key));
  console.log(
    faults.length === 0 ? 'PT-RT-01 (user: topic) PASS' : `PT-RT-01 FAIL: ${faults.join('; ')}`,
  );
  process.exitCode = faults.length === 0 ? 0 : 1;
}
