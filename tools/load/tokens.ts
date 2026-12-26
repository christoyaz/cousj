// B101 part 2: signs in fictitious demo members and writes their access tokens to one file, for the signed-in k6
// scenario (load/k6/signed-in.js) to read. `node tools/load/tokens.ts --out <file> --count <n> [--api <origin>]`.
// It refuses every API but the local stack (127.0.0.1/localhost with an explicit port) and, for Christo's one small
// staging run (23 Dec 2026), our own staging API: then every hop of the sign-in must stay on our staging API or
// identity provider, at most 20 members are signed in, one every few seconds, and a staff persona is never one of
// them (STAFF_CODES). The tokens are real, short-lived JWTs of that stack. The file holds only
// fictitious members' short-lived tokens, is written with mode 0600 and must live outside the repository (a path
// under the repository root is refused). The sign-in is the app's own: GoTrue /authorize, Keycloak's login page,
// the PKCE code exchange (the same steps as tools/push/push-token.int.test.ts).
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { read, repoRoot } from '../checks/lib/repo.ts';
import { PERSONA_PASSWORD } from '../keycloak/realm.ts';
import { assertOutsideRepository, writePrivate } from './paths.ts';
import { quietWindow } from './run.ts';

/** The environment the Supabase CLI runs with here: its anonymous telemetry stays off (CLAUDE.md: no vendor reports). */
export function cliEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return { ...env, DO_NOT_TRACK: '1', SUPABASE_TELEMETRY_DISABLED: '1' };
}

export const LOCAL_API = 'http://127.0.0.1:54321';
export const STAGING_API = 'https://api.cousj-staging.duckdns.org';
const LOCAL_API_RE = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/;
/** The two hosts a staging sign-in may talk to: our API and our identity provider (01 §7.3, the staging realm). */
const STAGING_HOSTS = ['api.cousj-staging.duckdns.org', 'idp.cousj-staging.duckdns.org'];
/** The fictitious members that can sign in on the local stack: what `personaNames` can list (35 of the demo's 40). */
const MAX_COUNT = 35;
/** One request of a sign-in may take this long: a stalled hop must not carry a staging sign-in into a quiet window. */
export const HOP_TIMEOUT_MS = 20_000;
const MAX_STAGING_COUNT = 20;
/** The persona codes of staff accounts (a moderator, an admin): a load run never signs one in, nor a banned or suspended one. */
export const STAFF_CODES: readonly string[] = ['ADM', 'MOD', 'U-BAN', 'U-SUS'];

export const isStagingApi = (api: string): boolean => api === STAGING_API;
/** The app's own redirect of the stack (the scheme of its build, 01 §7.3). */
export const redirectFor = (api: string): string =>
  isStagingApi(api) ? 'cousj-staging://auth/callback' : 'cousj-dev://auth/callback';

export interface TokenArgs {
  api: string;
  out: string;
  count: number;
  /** Milliseconds between two sign-ins: 0 on the local stack, 3 s on staging unless a longer pause is given. */
  pauseMs: number;
}

export function parseTokenArgs(argv: readonly string[]): TokenArgs {
  let api = LOCAL_API;
  let out: string | undefined;
  let count = 0;
  let pause: number | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--api') api = argv[(i += 1)] ?? '';
    else if (arg === '--out') out = argv[(i += 1)];
    else if (arg === '--count') count = Number(argv[(i += 1)]);
    else if (arg === '--pause-ms') pause = Number(argv[(i += 1)]);
    else throw new Error(`unknown argument ${String(arg)}`);
  }
  if (!LOCAL_API_RE.test(api) && !isStagingApi(api)) {
    throw new Error(
      `the token minter signs in on the local stack or our staging API only, not ${api}`,
    );
  }
  if (out === undefined || out === '')
    throw new Error('--out is required (a file outside the repository)');
  const max = isStagingApi(api) ? MAX_STAGING_COUNT : MAX_COUNT;
  if (!Number.isInteger(count) || count < 1 || count > max) {
    throw new Error(`--count must be a whole number from 1 to ${String(max)}`);
  }
  const floor = isStagingApi(api) ? 3000 : 0;
  if (pause !== undefined && (!Number.isInteger(pause) || pause < floor || pause > 60_000)) {
    throw new Error(`--pause-ms must be a whole number from ${String(floor)} to 60000`);
  }
  return { api, out, count, pauseMs: pause ?? floor };
}

interface PersonaFile {
  personas: { username: string; refused?: string; code?: string }[];
}
interface DemoFile {
  states: Record<string, string>;
  drivers: string[];
}

/** Active, non-refused fictitious members: the demo's drivers first, then the others in file order. */
export function personaNames(count: number): string[] {
  const personas = (JSON.parse(read('packages/test-fixtures/personas.json')) as PersonaFile)
    .personas;
  const demo = JSON.parse(read('supabase/seed/demo.json')) as DemoFile;
  const active = personas
    .filter((p) => p.refused === undefined)
    .filter((p) => p.code === undefined || !STAFF_CODES.includes(p.code))
    .filter(
      (p) => (p.code === undefined ? 'active' : (demo.states[p.code] ?? 'active')) === 'active',
    )
    .map((p) => p.username);
  const drivers = demo.drivers.filter((d) => active.includes(d));
  return [...drivers, ...active.filter((u) => !drivers.includes(u))].slice(0, count);
}

export function tokenFileText(rows: readonly { user: string; token: string }[]): string {
  return JSON.stringify(rows.map(({ user, token }) => ({ user, token })));
}

/** The local stack's publishable key (a public default of the local CLI), from the environment or the CLI. */
export function publishableKey(api: string): string {
  const fromEnv = process.env['COUSJ_LOAD_APIKEY'];
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  if (isStagingApi(api))
    throw new Error('COUSJ_LOAD_APIKEY is not set (staging has no CLI to ask)');
  const out = execFileSync(
    process.execPath,
    [resolve(repoRoot, 'node_modules/supabase/dist/supabase.js'), 'status', '-o', 'json'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 60_000,
      env: cliEnv(process.env),
    },
  );
  const key = (JSON.parse(out) as { PUBLISHABLE_KEY?: string }).PUBLISHABLE_KEY;
  if (key === undefined) throw new Error('supabase status: no publishable key (is the stack up?)');
  return key;
}

/** A sandbox cannot resolve the sslip.io names of the local issuer: reach them on 127.0.0.1 (Node's fetch sends its own Host header; the dev issuer has a fixed hostname). */
export function viaLoopback(url: string): { url: string; host: string | null } {
  const m =
    /^(https?:\/\/)([a-z0-9-]+(?:\.[a-z0-9-]+)*\.127\.0\.0\.1\.sslip\.io)(:\d{1,5})?(\/.*)?$/i.exec(
      url,
    );
  if (m === null) return { url, host: null };
  return {
    url: `${m[1] ?? ''}127.0.0.1${m[3] ?? ''}${m[4] ?? ''}`,
    host: `${m[2] ?? ''}${m[3] ?? ''}`,
  };
}

/**
 * Every hop of the sign-in stays where the run is: the local machine for the local stack, our staging API and
 * identity provider (over https) for staging. A persona's password is never posted anywhere else.
 */
export function hopAllowed(api: string, url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(viaLoopback(url).url);
  } catch {
    return false;
  }
  if (parsed.username !== '' || parsed.password !== '') return false;
  if (isStagingApi(api)) {
    return (
      parsed.protocol === 'https:' && parsed.port === '' && STAGING_HOSTS.includes(parsed.hostname)
    );
  }
  return ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname);
}

export async function hop(api: string, url: string, init: RequestInit = {}): Promise<Response> {
  if (!hopAllowed(api, url)) {
    throw new Error(
      'the sign-in was sent to a host outside the run (the local stack or our staging host): refused',
    );
  }
  const target = viaLoopback(url);
  return fetch(target.url, {
    ...init,
    redirect: 'manual',
    signal: AbortSignal.timeout(HOP_TIMEOUT_MS),
  });
}

export async function signIn(api: string, key: string, username: string): Promise<string> {
  const auth = `${api}/auth/v1`;
  const verifier = randomBytes(56).toString('hex');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const query = new URLSearchParams({
    provider: 'keycloak',
    redirect_to: redirectFor(api),
    scopes: 'openid profile email',
    code_challenge: challenge,
    code_challenge_method: 's256',
  });
  const start = await hop(api, `${auth}/authorize?${query}`);
  const page = await hop(api, start.headers.get('location') ?? '');
  const jar = page.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  const action = /<form[^>]*id="kc-form-login"[^>]*action="([^"]+)"/.exec(await page.text())?.[1];
  if (action === undefined) throw new Error(`${username}: no login form`);
  const login = await hop(api, action.replaceAll('&amp;', '&'), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar },
    body: new URLSearchParams({ username, password: PERSONA_PASSWORD, credentialId: '' }),
  });
  if (login.status === 200) {
    // Keycloak shows the login form again when it does not accept the password. Nothing here tries another one,
    // retries, or asks for one: the student types it (Christo, 25 Dec 2026).
    throw new Error(
      `${username}: the login was not accepted: stop and tell the student; these members do not have the public demo password of the repository, and no session asks for another one`,
    );
  }
  const next = login.headers.get('location');
  if (login.status !== 302 || next === null) {
    throw new Error(
      `${username}: the login answered ${String(login.status)}${next === null ? ' without a place to go to' : ''}: stop and tell the student`,
    );
  }
  const back = await hop(api, next);
  const code = back.headers.get('location');
  if (code === null) {
    throw new Error(
      `${username}: the sign-in did not finish (the identity provider asked for something else, such as a new password): stop and tell the student; no session asks for it`,
    );
  }
  const authCode = new URL(code).searchParams.get('code');
  if (authCode === null) throw new Error(`${username}: no code in the redirect`);
  const token = await hop(api, `${auth}/token?grant_type=pkce`, {
    method: 'POST',
    headers: { apikey: key, 'content-type': 'application/json' },
    body: JSON.stringify({ auth_code: authCode, code_verifier: verifier }),
  });
  if (!token.ok) throw new Error(`${username}: the code exchange failed (${String(token.status)})`);
  return ((await token.json()) as { access_token: string }).access_token;
}

export interface MintDeps {
  key: string;
  names: (count: number) => string[];
  signIn: (api: string, key: string, user: string) => Promise<string>;
  sleep: (ms: number) => Promise<void>;
  now: () => Date;
  write: (path: string, text: string) => void;
}

/**
 * The sign-in loop. The token file's place is checked before anyone signs in; on staging the runner's quiet windows
 * (the host's backup and nightly) are checked before every sign-in, so a slow run cannot slide into one.
 */
export async function mint(args: TokenArgs, deps: MintDeps): Promise<number> {
  const out = assertOutsideRepository(args.out, 'the token file');
  const rows: { user: string; token: string }[] = [];
  const names = deps.names(args.count);
  if (names.length < args.count) {
    throw new Error(
      `only ${String(names.length)} of the ${String(args.count)} members asked for can sign in: ask for fewer`,
    );
  }
  for (const user of names) {
    if (rows.length > 0 && args.pauseMs > 0) await deps.sleep(args.pauseMs);
    if (isStagingApi(args.api)) {
      const quiet = quietWindow(deps.now());
      if (quiet !== null) throw new Error(`no sign-in on staging now: ${quiet}`);
    }
    rows.push({ user, token: await deps.signIn(args.api, deps.key, user) });
  }
  deps.write(out, tokenFileText(rows));
  return rows.length;
}

async function main(): Promise<void> {
  const args = parseTokenArgs(process.argv.slice(2));
  const count = await mint(args, {
    key: publishableKey(args.api),
    names: personaNames,
    signIn,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => new Date(),
    write: writePrivate,
  });
  process.stdout.write(
    `tokens: ${String(count)} fictitious members signed in on ${isStagingApi(args.api) ? 'our staging host' : 'the local stack'}\n`,
  );
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    process.stderr.write(`tokens: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
