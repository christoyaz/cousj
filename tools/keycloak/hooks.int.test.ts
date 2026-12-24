// B09 auth hooks, live (08 §5.5, §5.6, §5.12 items 3 and 4; 06 §5.7): the local GoTrue runs both hooks of
// supabase/config.toml against the running realm `usj-dev`. The four edge personas of personas.json, which
// got a session before B09 (B08a review R2-2), are refused at their first sign-in with the one generic
// answer, and leave no account; an eligible persona signs in and its token carries app_status and app_priv
// from the database; the ID-token grant, which skips the Before User Created hook, is refused by the Custom
// Access Token hook (B08a review R2-3); bootstrap-admin.sh refuses an e-mail and an unknown tid + oid, and
// makes a signed-in persona admin, which its next token shows. Needs `pnpm dev:up` (or the CI `db` job);
// the allow-lists are set by tools/keycloak/auth-gucs.ts before the suite (vitest.idp.setup.ts).
// Fictitious personas only; the output carries statuses and claim names, never a token or an e-mail.
// Usage: pnpm idp:test
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DB_CONTAINER } from '../checks/lib/containers.ts';
import { repoRoot } from '../checks/lib/repo.ts';
import { LOCAL_CLIENT_SECRET, PERSONA_PASSWORD, loadPersonas, type Persona } from './realm.ts';

const ISSUER =
  process.env['KEYCLOAK_ISSUER_URL'] ?? 'http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev';
const CALLBACK =
  process.env['GOTRUE_CALLBACK_URL'] ?? 'http://api.127.0.0.1.sslip.io:54321/auth/v1/callback';
const API = process.env['SUPABASE_API_URL'] ?? 'http://127.0.0.1:54321';
const AUTH = `${API}/auth/v1`;
const REDIRECT = 'cousj-dev://auth/callback';
// The CLI's database container (project_id cousj in supabase/config.toml).
const PSQL = `docker exec -i ${DB_CONTAINER} psql -U postgres -d postgres`;

function publishableKey(): string {
  const fromEnv = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  const out = execFileSync(
    process.execPath,
    [join(repoRoot, 'node_modules/supabase/dist/supabase.js'), 'status', '-o', 'json'],
    { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  const key = (JSON.parse(out) as { PUBLISHABLE_KEY?: string }).PUBLISHABLE_KEY;
  if (key === undefined) throw new Error('supabase status: no publishable key (is the stack up?)');
  return key;
}
const KEY = publishableKey();

const personas = loadPersonas().personas;
function persona(username: string): Persona {
  const found = personas.find((p) => p.username === username);
  if (found === undefined) throw new Error(`personas.json: no ${username}`);
  return found;
}

/** One SQL statement on the local database as its owner; the result rows, tab-free. */
function sql(statement: string): string {
  return execFileSync(
    'docker',
    ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-XAtq'],
    {
      input: statement,
      encoding: 'utf8',
    },
  ).trim();
}

/** Git Bash on Windows (never WSL's bash.exe); bash on Linux. */
function bash(): string {
  const git = join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'Git', 'bin', 'bash.exe');
  return process.platform === 'win32' && existsSync(git) ? git : 'bash';
}

function bootstrap(...args: string[]): { status: number | null; stdout: string; stderr: string } {
  const run = spawnSync(bash(), [join(repoRoot, 'infra/scripts/bootstrap-admin.sh'), ...args], {
    encoding: 'utf8',
    env: { ...process.env, BOOTSTRAP_PSQL: PSQL },
  });
  return { status: run.status, stdout: run.stdout.trim(), stderr: run.stderr };
}

function pkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(56).toString('hex');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

function cookies(response: Response, jar: Map<string, string>): string {
  for (const line of response.headers.getSetCookie()) {
    const [pair = ''] = line.split(';');
    const at = pair.indexOf('=');
    if (at > 0) jar.set(pair.slice(0, at), pair.slice(at + 1));
  }
  return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
}

/** Keycloak's login for a persona; returns GoTrue's callback URL, which carries Keycloak's code. */
async function keycloakLogin(username: string, challenge: string): Promise<string> {
  const query = new URLSearchParams({
    provider: 'keycloak',
    redirect_to: REDIRECT,
    scopes: 'openid profile email',
    code_challenge: challenge,
    code_challenge_method: 's256',
  });
  const start = await fetch(`${AUTH}/authorize?${query}`, { redirect: 'manual' });
  const page = await fetch(start.headers.get('location') ?? '', { redirect: 'manual' });
  const jar = new Map<string, string>();
  const action = /<form[^>]*id="kc-form-login"[^>]*action="([^"]+)"/.exec(await page.text())?.[1];
  if (action === undefined) throw new Error(`${username}: no login form`);
  const login = await fetch(action.replaceAll('&amp;', '&'), {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: cookies(page, jar) },
    body: new URLSearchParams({ username, password: PERSONA_PASSWORD, credentialId: '' }),
  });
  const callback = login.headers.get('location') ?? '';
  expect(callback.startsWith(`${CALLBACK}?`), `${username}: sign-in`).toBe(true);
  return callback;
}

/** The whole app sign-in: Keycloak, GoTrue's callback (the Before User Created hook), the app's redirect. */
async function signIn(username: string): Promise<{ back: URL; verifier: string }> {
  const { verifier, challenge } = pkce();
  const callback = await keycloakLogin(username, challenge);
  const back = await fetch(callback, { redirect: 'manual' });
  expect(back.status).toBe(302);
  return { back: new URL(back.headers.get('location') ?? ''), verifier };
}

interface TokenAnswer {
  status: number;
  access_token?: string;
  refresh_token?: string;
  error_code?: string;
}

async function token(grant: string, body: object): Promise<TokenAnswer> {
  const response = await fetch(`${AUTH}/token?grant_type=${grant}`, {
    method: 'POST',
    headers: { apikey: KEY, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, ...((await response.json()) as Omit<TokenAnswer, 'status'>) };
}

/** A persona's session through the app's PKCE flow. */
async function session(username: string): Promise<TokenAnswer> {
  const { back, verifier } = await signIn(username);
  return token('pkce', { auth_code: back.searchParams.get('code'), code_verifier: verifier });
}

function claims(jwt: string | undefined): Record<string, unknown> {
  return JSON.parse(
    Buffer.from((jwt ?? '..').split('.')[1] ?? '', 'base64url').toString('utf8') || '{}',
  ) as Record<string, unknown>;
}

const accounts = (p: Persona): number =>
  Number(
    sql(
      `select count(*) from auth.identities where provider = 'keycloak' and provider_id = '${p.sub}';`,
    ),
  );

describe('the Before User Created hook, live: the edge personas (08 §5.5, §5.12 item 4)', () => {
  it.each(
    personas.filter((p) => p.refused !== undefined).map((p) => [p.username, p.refused] as const),
  )(
    '%s (rule %s) is refused at its first sign-in, with the one generic answer, and gets no account',
    async (username) => {
      const { back } = await signIn(username);
      expect(`${back.protocol}//${back.host}${back.pathname}`).toBe(REDIRECT);
      // No code and no reason: the app shows "This account can't use CoUSJ." (05 §4.4; 08 §5.4 step 6).
      expect(back.searchParams.get('code')).toBeNull();
      expect(back.searchParams.get('error')).toBe('access_denied');
      expect(back.searchParams.get('error_description')).toBe('not_eligible');
      expect(accounts(persona(username))).toBe(0);
    },
  );

  // T-HOOK-BUC-08 on GoTrue's real event: the keyed hash of a ban outlives the account (08 §13.3). The ban
  // row and the test key are removed again, whatever happens.
  it('karim.haddad (rule B8), banned and with no account left, gets none back', async () => {
    const karim = persona('karim.haddad');
    // One transaction that stops at the first error: the key is created here or the test does not run.
    const banned = `private.subject_hash('${karim.tid}', '${karim.oid ?? ''}')`;
    sql(`\\set ON_ERROR_STOP on
         begin;
         delete from auth.users where id in
           (select user_id from auth.identities where provider = 'keycloak' and provider_id = '${karim.sub}');
         select vault.create_secret('fictitious-idp-test-key', 'ban_hash_key');
         insert into private.banned_subjects (subject_hash, action_id) values (${banned}, gen_random_uuid());
         commit;`);
    try {
      const { back } = await signIn(karim.username);
      expect(back.searchParams.get('code')).toBeNull();
      expect(back.searchParams.get('error_description')).toBe('not_eligible');
      expect(accounts(karim)).toBe(0);
    } finally {
      sql(
        `delete from private.banned_subjects; delete from vault.secrets where name = 'ban_hash_key';`,
      );
    }
  });
});

describe('the Custom Access Token hook, live (08 §5.5 C1 to C7)', () => {
  it('signs an eligible persona in: app_status and app_priv from the database, no role claim', async () => {
    const answer = await session('karim.haddad');
    expect(answer.status).toBe(200);
    const jwt = claims(answer.access_token);
    expect(jwt['app_status']).toBe('active');
    expect(jwt['app_priv']).toEqual([]);
    expect(Object.keys(jwt)).not.toContain('app_badge');
    // First-login provisioning (C3): the link keyed on tid + oid, the card with the IdP role as the badge.
    const karim = persona('karim.haddad');
    expect(
      sql(
        `select l.provider || '|' || l.tid || '|' || p.first_name || '|' || p.last_name || '|' || p.badge || '|' || pp.badge_source
         from private.identity_links l join public.profiles p on p.id = l.user_id
         join public.profile_private pp on pp.user_id = l.user_id where l.oid = '${karim.oid ?? ''}';`,
      ),
    ).toBe(`keycloak|${karim.tid}|Karim|Haddad|student|idp_role`);
    // C4: the real PKCE sign-in is an IdP sign-in ('oauth'), so it records this session's SSO time for step-up.
    expect(
      sql(
        `select count(*) from private.session_sso
         where session_id = '${String(jwt['session_id'])}' and user_id = '${String(jwt['sub'])}'
           and sso_at > now() - interval '5 minutes';`,
      ),
    ).toBe('1');
    // A refresh runs the hook again (C1 to C3 on every token) and keeps the claims.
    const refreshed = await token('refresh_token', { refresh_token: answer.refresh_token });
    expect(refreshed.status).toBe(200);
    expect(claims(refreshed.access_token)['app_status']).toBe('active');
  });

  it('refuses the ID-token grant: a foreign tenant gets no account, a member no token (08 §5.6; B08a R2-3)', async () => {
    // A Keycloak ID token for GoTrue's client: the persona signs in, and Keycloak's code is exchanged with
    // the realm's local client secret (dev-only, not a secret, 01 §6.3).
    const idToken = async (username: string): Promise<string> => {
      const callback = new URL(await keycloakLogin(username, pkce().challenge));
      const response = await fetch(`${ISSUER}/protocol/openid-connect/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: callback.searchParams.get('code') ?? '',
          redirect_uri: CALLBACK,
          client_id: 'cousj-supabase',
          client_secret: LOCAL_CLIENT_SECRET,
        }),
      });
      expect(response.status, `${username}: Keycloak token`).toBe(200);
      return ((await response.json()) as { id_token: string }).id_token;
    };
    const foreign = await token('id_token', {
      provider: 'keycloak',
      id_token: await idToken('foreign.tenant'),
    });
    expect(foreign.status).toBeGreaterThanOrEqual(400);
    expect(foreign.access_token).toBeUndefined();
    expect(accounts(persona('foreign.tenant'))).toBe(0);
    // An existing member on the same grant: GoTrue rewrites the identity from the ID token, which carries
    // none of the flat claims (Keycloak adds them to userinfo only, 01 §8.2), so C2 refuses the token: this
    // path is re-checked on every token, whatever the other hook saw. The app's own sign-in restores it.
    const karim = await token('id_token', {
      provider: 'keycloak',
      id_token: await idToken('karim.haddad'),
    });
    expect(karim.status).toBe(403);
    expect(karim.access_token).toBeUndefined();
    expect((await session('karim.haddad')).status).toBe(200);
  });
});

describe('infra/scripts/bootstrap-admin.sh (06 §5.7)', () => {
  it('refuses an e-mail argument, without touching the database', () => {
    const run = bootstrap('--email', persona('joseph.chahine').email);
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('an e-mail is never an argument');
    expect(
      bootstrap(
        '--tid',
        persona('joseph.chahine').email,
        '--oid',
        persona('joseph.chahine').oid ?? '',
      ).status,
    ).toBe(2);
    expect(
      bootstrap('--tid', 'not-a-uuid', '--oid', persona('joseph.chahine').oid ?? '').status,
    ).toBe(2);
    expect(bootstrap('--user', 'joseph.chahine').status).toBe(2);
  });

  it('refuses an unknown tid + oid: the person has not signed in yet', () => {
    const run = bootstrap(
      '--tid',
      persona('joseph.chahine').tid,
      '--oid',
      '0d000000-0000-4000-8000-0000000000ee',
    );
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain('not_found');
    expect(run.stdout).toBe('');
  });

  it('makes a signed-in persona admin by tid + oid; the next token shows it in app_priv', async () => {
    const joseph = persona('joseph.chahine');
    expect((await session(joseph.username)).status).toBe(200);
    // The suite runs again on the same stack: start from no role.
    sql(
      `delete from public.user_roles where user_id = (select user_id from private.identity_links where oid = '${joseph.oid ?? ''}');`,
    );
    const run = bootstrap('--tid', joseph.tid, '--oid', joseph.oid ?? '');
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/^[0-9a-f-]{36}$/);
    expect(
      sql(
        `select count(*) from private.audit_log where action = 'role.bootstrap' and entity_id = '${run.stdout}';`,
      ),
    ).not.toBe('0');
    expect(claims((await session(joseph.username)).access_token)['app_priv']).toEqual(['admin']);
    expect(bootstrap('--tid', joseph.tid, '--oid', joseph.oid ?? '').stderr).toContain(
      'already_has_role',
    );
  });
});
