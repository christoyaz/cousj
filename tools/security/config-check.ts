// The test-only objects never reach a deployed database (design 09 §4.3, 08 §7.3; B10). The pgTAP helpers
// (schema `tests`, supabase/tests/fixtures/helpers.sql) and pgTAP exist only inside a test transaction, so:
// statically, no migration and no seed creates or uses schema `tests` or installs a test extension (what a
// staging or production database is built from); with --db, the local database, read right after
// `supabase db reset` (a staging-style database) and again after a pgTAP run, has neither.
// B16a part 5 adds 08 §5.3's Supabase Auth rules for the profiles the repository holds: local and CI
// (supabase/config.toml, keycloak only) and staging and production (the compose auth service, upstream's file
// with our override on top). The host's .env is checked by infra/scripts/preflight.sh, and Auth's live
// /auth/v1/settings by smoke.sh after each deploy: the host runs no Node (08 §5.3, as built).
// The launcher is security/config-check.ts, where the design names it.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isAlias, isMap, isScalar, isSeq, parseDocument } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';

export interface SqlFile {
  path: string;
  text: string;
}

const TEST_EXTENSIONS = [
  'pgtap',
  'basejump-supabase_test_helpers',
  'supabase_test_helpers',
  'dbdev',
];
const SEED = 'supabase/seed.sql';
const TRANSACTION_ONLY = '(test helpers are installed only inside a test transaction)';

/** Every SQL file a deployed database is built from: the migrations and the seed. */
export function deployedSqlFiles(root: string = repoRoot): SqlFile[] {
  const paths = readdirSync(join(root, 'supabase/migrations'))
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => `supabase/migrations/${name}`);
  if (existsSync(join(root, SEED))) paths.push(SEED);
  return paths.map((path) => ({ path, text: readFileSync(join(root, path), 'utf8') }));
}

export function staticFindings(files: SqlFile[]): string[] {
  const findings: string[] = [];
  for (const { path, text } of files) {
    const code = text.replace(/--[^\n]*/g, '').replace(/\/\*[^]*?\*\//g, '');
    if (/\bcreate\s+schema\s+(?:if\s+not\s+exists\s+)?"?tests"?(?![\w$])/i.test(code)) {
      findings.push(`${path}: creates schema tests ${TRANSACTION_ONLY}`);
    } else if (/(?<![\w$.])"?tests"?\s*\.\s*\w/i.test(code)) {
      findings.push(`${path}: uses schema tests ${TRANSACTION_ONLY}`);
    }
    for (const extension of TEST_EXTENSIONS) {
      const pattern = new RegExp(
        `\\bcreate\\s+extension\\s+(?:if\\s+not\\s+exists\\s+)?"?${extension}"?(?![\\w-])`,
        'i',
      );
      if (pattern.test(code)) findings.push(`${path}: installs ${extension} (a test extension)`);
    }
  }
  return findings;
}

export function databaseFindings(state: { schemas: string[]; extensions: string[] }): string[] {
  const findings: string[] = [];
  if (state.schemas.includes('tests')) {
    findings.push('schema tests exists in the database (test helpers must never persist)');
  }
  for (const extension of state.extensions) {
    if (TEST_EXTENSIONS.includes(extension)) {
      findings.push(`extension ${extension} is installed in the database (a test extension)`);
    }
  }
  return findings;
}

export const STATE_SQL = `select pg_catalog.json_build_object(
  'schemas', (select pg_catalog.json_agg(nspname order by 1) from pg_catalog.pg_namespace),
  'extensions', coalesce((select pg_catalog.json_agg(extname order by 1) from pg_catalog.pg_extension), '[]'))`;

// ---------------------------------------------------------------------------------------------------------
// Supabase Auth (08 §5.1, §5.3; B16a part 5)
// ---------------------------------------------------------------------------------------------------------

export type TomlValue = string | number | boolean | TomlValue[];
export type Toml = Record<string, Record<string, TomlValue>>;

/** Drops a `#` comment that is not inside a string. */
function stripComment(line: string): string {
  let quote = '';
  for (let i = 0; i < line.length; i += 1) {
    const c = line.charAt(i);
    if (quote !== '') {
      if (c === '\\' && quote === '"') i += 1;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '#') return line.slice(0, i);
  }
  return line;
}

function tomlValue(text: string): TomlValue {
  const value = text.trim();
  if (value.startsWith('[')) {
    const inner = value.slice(1, value.lastIndexOf(']'));
    const items: TomlValue[] = [];
    for (const match of inner.matchAll(/"(?:[^"\\]|\\.)*"|'[^']*'|[^,\s]+/g))
      items.push(tomlValue(match[0]));
    return items;
  }
  if (value.startsWith("'")) return value.slice(1, -1);
  if (value.startsWith('"')) return JSON.parse(value) as string;
  if (value === 'true' || value === 'false') return value === 'true';
  const number = Number(value.replace(/_/g, ''));
  return Number.isNaN(number) ? value : number;
}

/**
 * The TOML subset supabase/config.toml uses: `[section]` headers, `key = value` with strings, numbers,
 * booleans and arrays (one line or several). Enough for the auth rules; not a general TOML parser.
 */
export function parseToml(text: string, unreadable: string[] = []): Toml {
  const out: Toml = {};
  let section = '';
  let pending = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = stripComment(raw).trim();
    if (pending === '' && line === '') continue;
    const header = pending === '' ? /^\[([^\]]+)\]$/.exec(line) : null;
    if (header) {
      // TOML allows spaces around a header's dots; a quoted or array-table header is reported instead.
      const name = header[1] ?? '';
      if (/^\s*[A-Za-z0-9_-]+(\s*\.\s*[A-Za-z0-9_-]+)*\s*$/.test(name)) {
        section = name.replace(/\s+/g, '');
      } else {
        section = line;
        unreadable.push(`section ${line}`);
      }
      out[section] ??= {};
      continue;
    }
    pending = pending === '' ? line : `${pending} ${line}`;
    // A multi-line array goes on until the line that closes it.
    if (/=\s*\[/.test(pending) && !pending.endsWith(']')) continue;
    const at = pending.indexOf('=');
    const key = at > 0 ? pending.slice(0, at).trim() : '';
    // A quoted or dotted key, an inline table, a line with no `=`: reported, never guessed.
    if (
      /^[A-Za-z0-9_-]+$/.test(key) &&
      !pending
        .slice(at + 1)
        .trim()
        .startsWith('{')
    ) {
      (out[section] ??= {})[key] = tomlValue(pending.slice(at + 1));
    } else {
      unreadable.push(`[${section}] ${pending}`);
    }
    pending = '';
  }
  return out;
}

const HOOKS = {
  before_user_created: 'pg-functions://postgres/private/hook_before_user_created',
  custom_access_token: 'pg-functions://postgres/private/hook_custom_access_token',
} as const;
/** A redirect entry GoTrue matches as a glob (`*`, `**`, `?`, `[...]`, `{...}`) is not an exact entry. */
const GLOB = /[*?[\]{}]/;

/** supabase/config.toml: the local and CI profile, where keycloak is the one provider (08 §5.1). */
export function localAuthFindings(text: string): string[] {
  const unreadable: string[] = [];
  const toml = parseToml(text, unreadable);
  const auth = toml['auth'] ?? {};
  const where = 'supabase/config.toml';
  const findings: string[] = [];
  for (const line of unreadable) {
    if (/^section \[\[?\s*auth\b/.test(line)) findings.push(`${where}: ${line} cannot be read`);
    else if (/^\[auth[.\]]/.test(line)) {
      findings.push(`${where}: ${line.replace('] ', '] cannot be read: ')}`);
    }
  }
  const providers = Object.keys(toml)
    .filter((section) => section.startsWith('auth.external.'))
    .map((section) => ({
      name: section.slice('auth.external.'.length),
      // Only a plain false (or no key) is off: the CLI also reads a string or env(...).
      on: (toml[section]?.['enabled'] ?? false) !== false,
    }));
  for (const { name, on } of providers) {
    if (on && name !== 'keycloak') {
      findings.push(
        `${where}: provider ${name} is enabled (local and CI sign in with keycloak only)`,
      );
    }
  }
  if (!providers.some(({ name, on }) => name === 'keycloak' && on)) {
    findings.push(
      `${where}: provider keycloak must be enabled (local and CI sign in with keycloak only)`,
    );
  }
  for (const section of ['auth.email', 'auth.sms']) {
    if (toml[section]?.['enable_signup'] !== false) {
      findings.push(`${where}: [${section}] enable_signup must be false (SSO only)`);
    }
  }
  if (auth['enable_anonymous_sign_ins'] !== false) {
    findings.push(`${where}: [auth] enable_anonymous_sign_ins must be false (SSO only)`);
  }
  if (auth['enable_manual_linking'] !== false) {
    findings.push(`${where}: [auth] enable_manual_linking must be false (one identity per member)`);
  }
  for (const section of Object.keys(toml).filter((s) => s.startsWith('auth.third_party.'))) {
    if (toml[section]?.['enabled'] !== false) {
      findings.push(`${where}: [${section}] must be off (only our own Auth issues tokens)`);
    }
  }
  for (const section of Object.keys(toml).filter(
    (s) => s.startsWith('auth.web3.') || s === 'auth.oauth_server' || s === 'auth.saml',
  )) {
    if ((toml[section]?.['enabled'] ?? false) !== false) {
      findings.push(`${where}: [${section}] must be off (SSO only)`);
    }
  }
  const expected: [string, TomlValue][] = [
    ['jwt_expiry', 3600],
    ['enable_refresh_token_rotation', true],
    ['refresh_token_reuse_interval', 10],
  ];
  for (const [key, value] of expected) {
    if (auth[key] !== value) findings.push(`${where}: [auth] ${key} must be ${String(value)}`);
  }
  const redirects = auth['additional_redirect_urls'];
  for (const entry of Array.isArray(redirects) ? redirects : []) {
    if (typeof entry !== 'string' || GLOB.test(entry)) {
      findings.push(
        `${where}: [auth] additional_redirect_urls must hold exact entries (no wildcard): ${String(entry)}`,
      );
    }
  }
  for (const [hook, uri] of Object.entries(HOOKS)) {
    const section = toml[`auth.hook.${hook}`];
    if (section?.['enabled'] !== true || section['uri'] !== uri) {
      findings.push(`${where}: [auth.hook.${hook}] must be on with ${uri}`);
    }
  }
  return findings;
}

/** Set when an environment uses a Compose tag, an alias or a merge key: the plain merge would guess. */
const NOT_PLAIN = '<not a plain map>';

/** Set when a service takes variables from somewhere the environment map does not show. */
const OTHER_SOURCE = '<env_file or extends>';

/** One service's environment, map or list form, as strings. */
function serviceEnv(text: string, service: string): Record<string, string> {
  const env = parseDocument(text, { logLevel: 'error' }).getIn(
    ['services', service, 'environment'],
    true,
  );
  const out: Record<string, string> = {};
  const tagged = (node: unknown): boolean =>
    isAlias(node) || ((isMap(node) || isSeq(node)) && node.tag !== undefined);
  if (tagged(env)) out[NOT_PLAIN] = 'true';
  const document = parseDocument(text, { logLevel: 'error' });
  const node = document.getIn(['services', service], true);
  // `<<` or an alias on the service would bring either one in where hasIn cannot see it.
  const merged =
    isAlias(node) ||
    (isMap(node) && node.items.some((pair) => isScalar(pair.key) && pair.key.source === '<<'));
  if (merged || ['env_file', 'extends'].some((key) => document.hasIn(['services', service, key]))) {
    out[OTHER_SOURCE] = 'true';
  }
  if (isMap(env)) {
    for (const pair of env.items) {
      if (tagged(pair.value) || (isScalar(pair.value) && pair.value.tag !== undefined)) {
        out[NOT_PLAIN] = 'true';
      }
      if (isScalar(pair.key) && pair.key.value === '<<') out[NOT_PLAIN] = 'true';
      if (!isScalar(pair.key)) continue;
      const value: unknown = isScalar(pair.value) ? pair.value.value : '';
      out[String(pair.key.value)] =
        typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
          ? String(value)
          : '';
    }
  } else if (isSeq(env)) {
    for (const item of env.items) {
      if (!isScalar(item)) continue;
      const [name = '', ...rest] = String(item.value).split('=');
      out[name] = rest.join('=');
    }
  }
  return out;
}

/** The auth service's environment as Compose merges upstream's file and our override (key by key). */
export function composeAuthEnv(upstream: string, override: string): Record<string, string> {
  return { ...serviceEnv(upstream, 'auth'), ...serviceEnv(override, 'auth') };
}

/** Switches the override must pin to 'false', so no .env can turn a non-SSO way in on (08 §5.3). */
const PINNED_OFF = [
  'GOTRUE_EXTERNAL_EMAIL_ENABLED',
  'GOTRUE_EXTERNAL_PHONE_ENABLED',
  'GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED',
  'GOTRUE_MAILER_AUTOCONFIRM',
  'GOTRUE_SMS_AUTOCONFIRM',
];
/** The providers staging and production may turn on, from the .env that preflight.sh checks (08 §5.1). */
const DEPLOYED_PROVIDERS = ['KEYCLOAK', 'AZURE'];

/** The staging and production auth service (08 §5.1, §5.3); its .env values are preflight.sh's. */
export function deployedAuthFindings(env: Record<string, string>): string[] {
  const where = 'compose auth';
  const findings: string[] = [];
  if (NOT_PLAIN in env) {
    findings.push(
      `${where}: the environment must be a plain map (no !override, !reset, alias or merge key)`,
    );
  }
  if (OTHER_SOURCE in env) {
    findings.push(`${where}: no env_file or extends (they pass variables this check does not see)`);
  }
  for (const name of PINNED_OFF) {
    if (env[name] !== 'false') {
      findings.push(
        `${where}: ${name} must be 'false' in the override (SSO only, whatever the .env says)`,
      );
    }
  }
  for (const name of Object.keys(env)) {
    const provider = /^GOTRUE_EXTERNAL_(\w+)_ENABLED$/.exec(name)?.[1] ?? '';
    if (provider === '' || DEPLOYED_PROVIDERS.includes(provider)) continue;
    if (PINNED_OFF.includes(name) || env[name] === 'false') continue;
    findings.push(
      `${where}: ${name} must not be set (staging and production sign in with keycloak or azure only)`,
    );
  }
  for (const [name, why] of [
    ['GOTRUE_SECURITY_MANUAL_LINKING_ENABLED', 'one identity per member'],
    ['GOTRUE_SAML_ENABLED', 'SSO through the OIDC provider only'],
    ['GOTRUE_OAUTH_SERVER_ENABLED', 'Auth is no OAuth server for other apps'],
    ['GOTRUE_PASSKEY_ENABLED', 'SSO only'],
  ] as const) {
    if (name in env && env[name] !== 'false') {
      findings.push(`${where}: ${name} must be absent or 'false' (${why})`);
    }
  }
  for (const [hook, uri] of Object.entries(HOOKS)) {
    const name = `GOTRUE_HOOK_${hook.toUpperCase()}`;
    if (env[`${name}_ENABLED`] !== 'true' || env[`${name}_URI`] !== uri) {
      findings.push(`${where}: ${name} must be on with ${uri}`);
    }
  }
  // GoTrue must read the very .env names preflight.sh checks, with no default but off or empty, so no value
  // here can bypass it.
  for (const [name, source] of [
    ['GOTRUE_EXTERNAL_KEYCLOAK_ENABLED', 'KEYCLOAK_ENABLED'],
    ['GOTRUE_EXTERNAL_AZURE_ENABLED', 'AZURE_ENABLED'],
    ['GOTRUE_URI_ALLOW_LIST', 'ADDITIONAL_REDIRECT_URLS'],
    ['GOTRUE_JWT_EXP', 'JWT_EXPIRY'],
  ] as const) {
    if (!new RegExp(`^\\$\\{${source}(:-false|:-|:\\?[^}]*)?\\}$`).test(env[name] ?? '')) {
      findings.push(`${where}: ${name} must come from \${${source}} (preflight checks it)`);
    }
  }
  if (!(env['GOTRUE_SESSIONS_TIMEBOX'] ?? '').startsWith('${GOTRUE_SESSIONS_TIMEBOX')) {
    findings.push(`${where}: GOTRUE_SESSIONS_TIMEBOX must be set (the 30-day re-SSO)`);
  }
  return findings;
}
