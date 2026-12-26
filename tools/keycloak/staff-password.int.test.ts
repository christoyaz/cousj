// infra/keycloak/set-staff-password.sh (08 §5.1; the B16 card) against a real Keycloak of its own: the pinned
// image, the committed realm and a bootstrap admin, as staging has them. The realm is imported first, so the
// script changes a realm that already exists. What it guards: the public password stops working for both staff
// personas, the private one works, members keep the public one, a second factor someone added is removed, and
// nothing prints the password. `pnpm idp:test`; needs Docker.
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { read, repoRoot } from '../checks/lib/repo.ts';
import { LOCAL_CLIENT_SECRET, PERSONA_PASSWORD, REALM_PATH } from './realm.ts';

const NAME = `cousj-staff-password-test-${String(process.pid)}`;
const STAFF = ['joseph.chahine', 'lina.fares'];
const MEMBER = 'maya.khoury';
const PRIVATE = 'fictitious-staff-value-0123456789';
// Fictitious, for the throwaway container only.
const ADMIN = 'fictitious-admin-value-0123456789';
const CALLBACK = 'http://127.0.0.1/callback';
let base = '';

const image = (): string => {
  const pinned = /image: (quay\.io\/keycloak\/keycloak:\S+@sha256:[0-9a-f]{64})/.exec(
    read('infra/compose/docker-compose.cousj.yml'),
  )?.[1];
  if (pinned === undefined) throw new Error('the staging compose pins no Keycloak image');
  return pinned;
};

const SCRIPT_IN_CONTAINER = '/tmp/set-staff-password.sh';

/** Writes the committed script into the container and runs it there, as demo-reset.sh does: the value on stdin. */
function staffPassword(mode: string, input: string, env: string[] = []) {
  execFileSync('docker', ['exec', '-i', NAME, 'tee', SCRIPT_IN_CONTAINER], {
    input: read('infra/keycloak/set-staff-password.sh'),
    stdio: ['pipe', 'ignore', 'inherit'],
  });
  const result = spawnSync(
    'docker',
    [
      'exec',
      '-i',
      ...env.flatMap((pair) => ['-e', pair]),
      NAME,
      'timeout',
      '120',
      'bash',
      SCRIPT_IN_CONTAINER,
      mode,
    ],
    { encoding: 'utf8', input, timeout: 150_000 },
  );
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

/** True when the realm's sign-in form takes this password: it answers with a code for the client. */
async function signsIn(username: string, password: string): Promise<boolean> {
  const query = new URLSearchParams({
    client_id: 'cousj-supabase',
    redirect_uri: CALLBACK,
    response_type: 'code',
    scope: 'openid',
  });
  const page = await fetch(`${base}/realms/usj-dev/protocol/openid-connect/auth?${query}`, {
    redirect: 'manual',
  });
  const jar = page.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
  const action = /action="([^"]+)"/.exec(await page.text())?.[1]?.replaceAll('&amp;', '&');
  if (action === undefined) throw new Error('the sign-in page has no form');
  const url = new URL(action);
  const answer = await fetch(`${base}${url.pathname}${url.search}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie: jar, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username, password, credentialId: '' }),
  });
  return (answer.headers.get('location') ?? '').includes('code=');
}

/** The port Docker gives the container changes at a restart, so it is read again each time. */
async function ready(): Promise<void> {
  const port = execFileSync('docker', ['port', NAME, '8080/tcp'], { encoding: 'utf8' })
    .trim()
    .split(':')
    .pop();
  base = `http://127.0.0.1:${String(port)}`;
  const deadline = Date.now() + 170_000;
  for (;;) {
    const up = await fetch(`${base}/realms/usj-dev/.well-known/openid-configuration`)
      .then((response) => response.ok)
      .catch(() => false);
    if (up) return;
    if (Date.now() > deadline) throw new Error('Keycloak did not start');
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

/**
 * Someone who knows the public password asks to change it (kc_action) and keeps the form open. Returns a function
 * that sends the form later with their own new password.
 */
async function holdPasswordForm(username: string): Promise<(chosen: string) => Promise<void>> {
  const query = new URLSearchParams({
    client_id: 'cousj-supabase',
    redirect_uri: CALLBACK,
    response_type: 'code',
    scope: 'openid',
    kc_action: 'UPDATE_PASSWORD',
  });
  const jar = new Map<string, string>();
  const keep = (response: Response): void => {
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = ''] = cookie.split(';');
      jar.set(pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1));
    }
  };
  const header = (): string => [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
  const post = async (html: string, fields: Record<string, string>): Promise<Response> => {
    const action = /action="([^"]+)"/.exec(html)?.[1]?.replaceAll('&amp;', '&');
    if (action === undefined) throw new Error('no form');
    const url = new URL(action);
    return fetch(`${base}${url.pathname}${url.search}`, {
      method: 'POST',
      redirect: 'manual',
      headers: { cookie: header(), 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields),
    });
  };
  const page = await fetch(`${base}/realms/usj-dev/protocol/openid-connect/auth?${query}`, {
    redirect: 'manual',
  });
  keep(page);
  let answer = await post(await page.text(), {
    username,
    password: PERSONA_PASSWORD,
    credentialId: '',
  });
  keep(answer);
  const location = answer.headers.get('location');
  if (location !== null) {
    const url = new URL(location);
    answer = await fetch(`${base}${url.pathname}${url.search}`, {
      redirect: 'manual',
      headers: { cookie: header() },
    });
    keep(answer);
  }
  const form = await answer.text();
  expect(form).toContain('password-new');
  return async (chosen) => {
    await post(form, { 'password-new': chosen, 'password-confirm': chosen });
  };
}

/** An admin call of the test itself (never of the script), to plant and to read credentials. */
async function admin(method: string, path: string, body?: unknown): Promise<unknown> {
  const token = (await (
    await fetch(`${base}/realms/master/protocol/openid-connect/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'password',
        client_id: 'admin-cli',
        username: 'kcadmin',
        password: ADMIN,
      }),
    })
  ).json()) as { access_token: string };
  const response = await fetch(`${base}/admin/realms/usj-dev${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token.access_token}`,
      'content-type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${String(response.status)}`);
  const text = await response.text();
  return text === '' ? undefined : (JSON.parse(text) as unknown);
}

const userId = async (username: string): Promise<string> => {
  const users = (await admin('GET', `/users?username=${username}&exact=true`)) as { id: string }[];
  const id = users[0]?.id;
  if (id === undefined) throw new Error(`no ${username}`);
  return id;
};

const credentialTypes = async (username: string): Promise<string[]> => {
  const list = (await admin('GET', `/users/${await userId(username)}/credentials`)) as {
    type: string;
  }[];
  return list.map((credential) => credential.type).sort();
};

beforeAll(async () => {
  execFileSync('docker', [
    'run',
    '-d',
    '--name',
    NAME,
    '-p',
    '127.0.0.1::8080',
    '-e',
    'KC_BOOTSTRAP_ADMIN_USERNAME=kcadmin',
    '-e',
    `KC_BOOTSTRAP_ADMIN_PASSWORD=${ADMIN}`,
    '-e',
    'KC_HEALTH_ENABLED=true',
    '-e',
    'JAVA_OPTS_KC_HEAP=-Xms256m -Xmx512m',
    '-e',
    `KEYCLOAK_SECRET=${LOCAL_CLIENT_SECRET}`,
    '-e',
    `GOTRUE_CALLBACK_URL=${CALLBACK}`,
    '-e',
    'CONSOLE_LOGIN_URL=http://127.0.0.1/login',
    '-v',
    `${join(repoRoot, REALM_PATH)}:/opt/keycloak/data/import/realm-usj-dev.json:ro`,
    image(),
    'start-dev',
    '--import-realm',
  ]);
  await ready();
}, 180_000);

afterAll(() => {
  spawnSync('docker', ['rm', '-f', NAME]);
});

describe('set-staff-password.sh on a realm that already exists', { timeout: 180_000 }, () => {
  it('starts with the public password working for both staff personas', async () => {
    for (const username of STAFF) expect(await signsIn(username, PERSONA_PASSWORD)).toBe(true);
  });

  it('check finds the accounts and changes nothing', async () => {
    const run = staffPassword('check', '');
    expect(run.status, run.out).toBe(0);
    for (const username of STAFF) expect(await signsIn(username, PERSONA_PASSWORD)).toBe(true);
  });

  it('refuses a public or short value on standard input, and a wrong admin password', async () => {
    for (const value of [PERSONA_PASSWORD, 'too-short', '']) {
      expect(staffPassword('set', `${value}\n`).status, value).not.toBe(0);
    }
    const wrong = staffPassword('set', `${PRIVATE}\n`, ['KC_BOOTSTRAP_ADMIN_PASSWORD=wrong-value']);
    expect(wrong.status).not.toBe(0);
    expect(wrong.out).toContain('the Keycloak admin sign-in failed');
    expect(wrong.out).not.toContain(PRIVATE);
    for (const username of STAFF) expect(await signsIn(username, PERSONA_PASSWORD)).toBe(true);
  });

  it('set: the private password works, the public one does not, and no second factor survives', async () => {
    const held = await holdPasswordForm('joseph.chahine');
    const attributes = async (): Promise<unknown> =>
      ((await admin('GET', `/users/${await userId('joseph.chahine')}`)) as { attributes: unknown })
        .attributes;
    const before = await attributes();
    // Someone who knew the public password added an authenticator of their own.
    const id = await userId('lina.fares');
    const user = (await admin('GET', `/users/${id}`)) as Record<string, unknown>;
    await admin('PUT', `/users/${id}`, {
      ...user,
      credentials: [
        {
          type: 'otp',
          secretData: JSON.stringify({ value: 'fictitious-otp-seed' }),
          credentialData: JSON.stringify({
            subType: 'totp',
            digits: 6,
            period: 30,
            algorithm: 'HmacSHA1',
          }),
        },
      ],
    });
    expect(await credentialTypes('lina.fares')).toEqual(['otp', 'password']);

    // The order demo-reset.sh keeps: the accounts are closed, Keycloak restarts, then the password is set.
    const closed = staffPassword('disable', '');
    expect(closed.status, closed.out).toBe(0);
    expect(await signsIn('joseph.chahine', PERSONA_PASSWORD)).toBe(false);
    execFileSync('docker', ['restart', NAME]);
    await ready();
    const run = staffPassword('set', `${PRIVATE}\n`);
    expect(run.status, run.out).toBe(0);
    expect(run.out).not.toContain(PRIVATE);
    // The form held since before: sending it now changes nothing. (The private password is tried first: two
    // wrong tries in a row lock an account for a while, which would make any later check fail for that alone.)
    await held('fictitious-attacker-value-000000');
    expect(await signsIn('joseph.chahine', PRIVATE)).toBe(true);
    // Closing and opening an account keeps what its sign-in claims are made of.
    expect(await attributes()).toEqual(before);
    for (const username of STAFF) {
      expect(await signsIn(username, PRIVATE), username).toBe(true);
      expect(await signsIn(username, PERSONA_PASSWORD), username).toBe(false);
      expect(await credentialTypes(username)).toEqual(['password']);
    }
    expect(await signsIn(MEMBER, PERSONA_PASSWORD)).toBe(true);
    // The server's own log never holds the value either.
    const logs = spawnSync('docker', ['logs', NAME], { encoding: 'utf8' });
    expect(`${logs.stdout}${logs.stderr}`).not.toContain(PRIVATE);
    // A second run, as the next demo reset does, goes through the same way.
    expect(staffPassword('set', `${PRIVATE}\n`).status).toBe(0);
  });
});
