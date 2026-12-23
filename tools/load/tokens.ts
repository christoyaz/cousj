// B101 part 2: signs in fictitious demo members of the LOCAL stack and writes their access tokens to one file, for
// the signed-in k6 scenario (load/k6/signed-in.js) to read. `node tools/load/tokens.ts --out <file> --count <n>`.
// It refuses every API but 127.0.0.1/localhost with an explicit port: a token minter has no business near staging
// (staging has no persona passwords this way) and the tokens are real JWTs of the local stack. The file holds only
// fictitious members' short-lived tokens, is written with mode 0600 and must live outside the repository (a path
// under the repository root is refused). The sign-in is the app's own: GoTrue /authorize, Keycloak's login page,
// the PKCE code exchange (the same steps as tools/push/push-token.int.test.ts).
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { read, repoRoot } from '../checks/lib/repo.ts';
import { PERSONA_PASSWORD } from '../keycloak/realm.ts';
import { assertOutsideRepository, writePrivate } from './paths.ts';

/** The environment the Supabase CLI runs with here: its anonymous telemetry stays off (CLAUDE.md: no vendor reports). */
export function cliEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return { ...env, DO_NOT_TRACK: '1', SUPABASE_TELEMETRY_DISABLED: '1' };
}

export const LOCAL_API = 'http://127.0.0.1:54321';
const LOCAL_API_RE = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/;
const REDIRECT = 'cousj-dev://auth/callback';
const MAX_COUNT = 40;

export interface TokenArgs {
  api: string;
  out: string;
  count: number;
}

export function parseTokenArgs(argv: readonly string[]): TokenArgs {
  let api = LOCAL_API;
  let out: string | undefined;
  let count = 0;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--api') api = argv[(i += 1)] ?? '';
    else if (arg === '--out') out = argv[(i += 1)];
    else if (arg === '--count') count = Number(argv[(i += 1)]);
    else throw new Error(`unknown argument ${String(arg)}`);
  }
  if (!LOCAL_API_RE.test(api))
    throw new Error(`the token minter signs in on the local stack only, not ${api}`);
  if (out === undefined || out === '')
    throw new Error('--out is required (a file outside the repository)');
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
    throw new Error(`--count must be a whole number from 1 to ${String(MAX_COUNT)}`);
  }
  return { api, out, count };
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
function publishableKey(): string {
  const fromEnv = process.env['COUSJ_LOAD_APIKEY'];
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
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

/** A sandbox cannot resolve the sslip.io names of the local issuer: reach them on 127.0.0.1, keeping the Host header. */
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

/** Every hop of the sign-in goes to the local machine: a persona's password is never posted anywhere else. */
export function loopbackOnly(url: string): void {
  let host: string;
  try {
    host = new URL(viaLoopback(url).url).hostname;
  } catch {
    throw new Error('the sign-in followed a link that is not a URL: it stays on the local stack');
  }
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '[::1]') {
    throw new Error('the sign-in was sent to a host that is not local: refused');
  }
}

async function hop(url: string, init: RequestInit = {}): Promise<Response> {
  loopbackOnly(url);
  const target = viaLoopback(url);
  const headers = new Headers(init.headers);
  if (target.host !== null) headers.set('host', target.host);
  return fetch(target.url, { ...init, headers, redirect: 'manual' });
}

async function signIn(api: string, key: string, username: string): Promise<string> {
  const auth = `${api}/auth/v1`;
  const verifier = randomBytes(56).toString('hex');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const query = new URLSearchParams({
    provider: 'keycloak',
    redirect_to: REDIRECT,
    scopes: 'openid profile email',
    code_challenge: challenge,
    code_challenge_method: 's256',
  });
  const start = await hop(`${auth}/authorize?${query}`);
  const page = await hop(start.headers.get('location') ?? '');
  const jar = page.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  const action = /<form[^>]*id="kc-form-login"[^>]*action="([^"]+)"/.exec(await page.text())?.[1];
  if (action === undefined) throw new Error(`${username}: no login form`);
  const login = await hop(action.replaceAll('&amp;', '&'), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar },
    body: new URLSearchParams({ username, password: PERSONA_PASSWORD, credentialId: '' }),
  });
  const back = await hop(login.headers.get('location') ?? '');
  const code = new URL(back.headers.get('location') ?? '').searchParams.get('code');
  if (code === null) throw new Error(`${username}: no code in the redirect`);
  const token = await fetch(`${auth}/token?grant_type=pkce`, {
    method: 'POST',
    headers: { apikey: key, 'content-type': 'application/json' },
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
  if (!token.ok) throw new Error(`${username}: the code exchange failed (${String(token.status)})`);
  return ((await token.json()) as { access_token: string }).access_token;
}

async function main(): Promise<void> {
  const args = parseTokenArgs(process.argv.slice(2));
  const out = assertOutsideRepository(args.out, 'the token file');
  const key = publishableKey();
  const rows: { user: string; token: string }[] = [];
  for (const user of personaNames(args.count)) {
    rows.push({ user, token: await signIn(args.api, key, user) });
  }
  writePrivate(out, tokenFileText(rows));
  process.stdout.write(
    `tokens: ${String(rows.length)} fictitious members signed in on the local stack\n`,
  );
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    process.stderr.write(`tokens: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
