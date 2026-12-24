// The local sign-in host (design 01 §5.2.3, the single-issuer rule). GoTrue (in Docker), Keycloak and the
// browser that signs in must all see one issuer URL. On the PC and on an emulator or a phone on `adb
// reverse`, that is `idp.127.0.0.1.sslip.io`. A phone on the same Wi-Fi reaches the PC by its LAN address,
// so the issuer must be `idp.<LAN address>.sslip.io` everywhere.
//
// supabase/config.toml reads the issuer and the callback from the environment (KEYCLOAK_ISSUER_URL,
// GOTRUE_CALLBACK_URL); the Supabase CLI leaves an unset env(...) as literal text, so the default cannot
// live in that file. This script gives every command that starts the stack the same variables, derived from
// one input: COUSJ_LAN_IP, the PC's private IPv4 address (unset means 127.0.0.1, the unchanged default).
// It refuses anything but a private address: GoTrue trusts the issuer it is given, so it must never point
// at a host outside the owner's own network. The CI step that starts the stack sets the default values
// itself, and lan-env.test.ts keeps both in step.
//
// Usage:
//   node tools/dev/lan-env.ts <command ...>   run the command with the stack variables set
//   node tools/dev/lan-env.ts --check         fail unless the running GoTrue holds this issuer
//   node tools/dev/lan-env.ts --print         print the values the phone's build needs (names only)
// Local stack only. Nothing here is a secret.
import { execFileSync, spawnSync } from 'node:child_process';
import { AUTH_CONTAINER } from '../keycloak/auth-gucs.ts';

/** The sidecar's Keycloak container (compose project cousj-dev). */
const KEYCLOAK_CONTAINER = 'cousj-dev-keycloak-1';

/** The address used when COUSJ_LAN_IP is unset: the PC itself, which `adb reverse` also reaches. */
export const DEFAULT_LAN_IP = '127.0.0.1';

export interface StackEnv {
  COUSJ_LAN_IP: string;
  KEYCLOAK_ISSUER_URL: string;
  GOTRUE_CALLBACK_URL: string;
  KC_HOSTNAME: string;
  /** The address of the API as the phone reaches it: the origin of the links export-my-data hands out (08 §20.10). */
  COUSJ_PUBLIC_API_URL: string;
  /** The environment name of the functions: config.toml gives it to them as APP_ENV, and export-my-data accepts http only for `local`. */
  COUSJ_STACK_APP_ENV: string;
}

const OCTET = /^(?:0|[1-9]\d{0,2})$/;

/** Whether the address is the default or one of the three private IPv4 ranges (RFC 1918). */
function allowed(octets: number[]): boolean {
  const [a, b] = octets;
  if (octets.join('.') === DEFAULT_LAN_IP) return true;
  return (
    a === 10 || (a === 172 && b !== undefined && b >= 16 && b <= 31) || (a === 192 && b === 168)
  );
}

/** The LAN address from COUSJ_LAN_IP: a plain private IPv4 address, or the default when unset or empty. */
export function parseLanIp(value: string | undefined): string {
  if (value === undefined || value === '') return DEFAULT_LAN_IP;
  const parts = value.split('.');
  const octets = parts.map((part) => (OCTET.test(part) ? Number(part) : Number.NaN));
  if (
    parts.length !== 4 ||
    octets.some((octet) => !(octet >= 0 && octet <= 255)) ||
    !allowed(octets)
  ) {
    throw new Error(
      `COUSJ_LAN_IP must be the PC's private IPv4 address (10.x.x.x, 172.16-31.x.x or 192.168.x.x), written like 192.168.1.20; got ${JSON.stringify(value)}`,
    );
  }
  return value;
}

/** The variables that config.toml and the compose file read, for one address. */
export function stackEnv(ip: string): StackEnv {
  const lan = parseLanIp(ip);
  return {
    COUSJ_LAN_IP: lan,
    KEYCLOAK_ISSUER_URL: `http://idp.${lan}.sslip.io:8080/realms/usj-dev`,
    GOTRUE_CALLBACK_URL: `http://api.${lan}.sslip.io:54321/auth/v1/callback`,
    KC_HOSTNAME: `http://idp.${lan}.sslip.io:8080`,
    COUSJ_PUBLIC_API_URL: `http://api.${lan}.sslip.io:54321`,
    COUSJ_STACK_APP_ENV: 'local',
  };
}

/** The two public values of the phone's build for the same address (apps/mobile/.env.example). */
export function phoneValues(ip: string): Record<string, string> {
  const lan = parseLanIp(ip);
  return {
    EXPO_PUBLIC_SUPABASE_URL: `http://api.${lan}.sslip.io:54321`,
    EXPO_PUBLIC_IDP_END_SESSION_URL: `http://idp.${lan}.sslip.io:8080/realms/usj-dev/protocol/openid-connect/logout`,
  };
}

/** The caller's environment with the stack variables set from COUSJ_LAN_IP alone (never from the caller's). */
export function wrappedEnv(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return { ...source, ...stackEnv(parseLanIp(source['COUSJ_LAN_IP'])) };
}

// GoTrue's names for the two settings config.toml fills (checked on a running stack).
const CONTAINER_SETTINGS = [
  ['GOTRUE_EXTERNAL_KEYCLOAK_URL', 'KEYCLOAK_ISSUER_URL'],
  ['GOTRUE_EXTERNAL_KEYCLOAK_REDIRECT_URI', 'GOTRUE_CALLBACK_URL'],
] as const;

/** What is wrong with the running GoTrue's issuer and callback, given its `NAME=value` environment lines. */
export function authSettingsProblems(expected: StackEnv, containerEnv: string[]): string[] {
  const problems: string[] = [];
  for (const [name, key] of CONTAINER_SETTINGS) {
    const line = containerEnv.find((entry) => entry.startsWith(`${name}=`));
    const actual = line?.slice(name.length + 1);
    if (actual === expected[key]) continue;
    if (actual === undefined) {
      problems.push(`${name} is not set in the GoTrue container: start the stack with pnpm dev:up`);
    } else if (actual.startsWith('env(')) {
      problems.push(
        `${name} is the literal text ${actual}: the stack was started without its variables. Run pnpm dev:down, then pnpm dev:up (not a bare supabase start)`,
      );
    } else {
      problems.push(
        `${name} is ${actual}, expected ${expected[key]}: the stack was started for another address. Run pnpm dev:down, then pnpm dev:up with COUSJ_LAN_IP set as you want`,
      );
    }
  }
  return problems;
}

/** What is wrong with the running Keycloak's host, given its `NAME=value` environment lines. */
export function keycloakSettingsProblems(expected: StackEnv, containerEnv: string[]): string[] {
  const line = containerEnv.find((entry) => entry.startsWith('KC_HOSTNAME='));
  const actual = line?.slice('KC_HOSTNAME='.length);
  if (actual === expected.KC_HOSTNAME) return [];
  return [
    `KC_HOSTNAME is ${actual ?? 'not set'} in the Keycloak container, expected ${expected.KC_HOSTNAME}: it was started another way. Run pnpm dev:down, then pnpm dev:up (never a bare docker compose up)`,
  ];
}

/* v8 ignore next -- @preserve */
function main(argv: string[]): number {
  let env: NodeJS.ProcessEnv;
  try {
    env = wrappedEnv(process.env);
  } catch (error) {
    console.error(`lan-env: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  const expected = stackEnv(env['COUSJ_LAN_IP'] ?? DEFAULT_LAN_IP);
  if (argv[0] === '--print') {
    console.log(`COUSJ_LAN_IP=${expected.COUSJ_LAN_IP}`);
    for (const [name, value] of Object.entries(phoneValues(expected.COUSJ_LAN_IP)))
      console.log(`${name}=${value}`);
    return 0;
  }
  if (argv[0] === '--check') {
    const containerEnv = (container: string): string[] =>
      execFileSync(
        'docker',
        ['inspect', '--format', '{{range .Config.Env}}{{println .}}{{end}}', container],
        { encoding: 'utf8' },
      ).split(/\r?\n/);
    const problems = authSettingsProblems(expected, containerEnv(AUTH_CONTAINER));
    // Keycloak is not up yet when the check runs right after `supabase start`: then GoTrue alone is checked.
    const keycloakUp =
      spawnSync('docker', ['inspect', '--format', '{{.State.Running}}', KEYCLOAK_CONTAINER], {
        encoding: 'utf8',
      }).stdout.trim() === 'true';
    if (keycloakUp)
      problems.push(...keycloakSettingsProblems(expected, containerEnv(KEYCLOAK_CONTAINER)));
    for (const problem of problems) console.error(`lan-env: ${problem}`);
    if (problems.length === 0)
      console.log(`lan-env: GoTrue signs in through ${expected.KEYCLOAK_ISSUER_URL}`);
    return problems.length === 0 ? 0 : 1;
  }
  if (argv.length === 0) {
    console.error('lan-env: usage: node tools/dev/lan-env.ts <command ...> | --check | --print');
    return 2;
  }
  // The command comes from package.json scripts. Only Windows needs a shell (to find pnpm's and the Supabase
  // CLI's .cmd shims); elsewhere the arguments go through untouched, quotes included.
  const [command = '', ...args] = argv;
  const result = spawnSync(command, args, {
    env,
    shell: process.platform === 'win32',
    stdio: 'inherit',
  });
  return result.status ?? 1;
}

/* v8 ignore next -- @preserve */
if (import.meta.main) process.exitCode = main(process.argv.slice(2));
