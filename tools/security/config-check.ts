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
    // A multi-line string would be read line by line as settings: reported, never guessed.
    if (line.includes('"""') || line.includes("'''")) {
      unreadable.push(`[${section}] ${line}`);
      continue;
    }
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
    // Only a bare key whose value starts with `[` opens an array: `=[` inside a quoted key or a string must
    // not swallow the next header.
    if (/^[A-Za-z0-9_-]+\s*=\s*\[/.test(pending) && !pending.endsWith(']')) continue;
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
  if (pending !== '') unreadable.push(`[${section}] ${pending}`);
  return out;
}

const HOOKS = {
  before_user_created: 'pg-functions://postgres/private/hook_before_user_created',
  custom_access_token: 'pg-functions://postgres/private/hook_custom_access_token',
} as const;
/** A redirect entry GoTrue matches as a glob (`*`, `**`, `?`, `[...]`, `{...}`) is not an exact entry. */
const GLOB = /[*?[\]{}]/;

/** A site URL is also a redirect permission: GoTrue accepts any path on it. */
const LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/;

/** The CLI prefers these to config.toml, and would leave this check reading a file nothing uses. */
export function shadowConfigFindings(root: string = repoRoot): string[] {
  return ['supabase/config.json', 'supabase/config.jsonc']
    .filter((name) => existsSync(join(root, name)))
    .map(
      (name) =>
        `${name}: the CLI reads it instead of config.toml, which is the file this check judges`,
    );
}

/** supabase/config.toml: the local and CI profile, where keycloak is the one provider (08 §5.1). */
export function localAuthFindings(text: string): string[] {
  const unreadable: string[] = [];
  const toml = parseToml(text, unreadable);
  const auth = toml['auth'] ?? {};
  const where = 'supabase/config.toml';
  const findings: string[] = [];
  // A quoted name can be any section and an unread line can hide the next header: every one is refused.
  for (const line of unreadable) {
    if (line.startsWith('section ')) findings.push(`${where}: ${line} cannot be read`);
    else findings.push(`${where}: ${line.replace('] ', '] cannot be read: ')}`);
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
  // The CLI reads `enabled` as the newer name of `enable_signup`, and it wins: each present key must be false.
  for (const section of ['auth.email', 'auth.sms']) {
    const set = ['enable_signup', 'enabled'].map((key) => toml[section]?.[key]);
    if (set.every((v) => v === undefined) || set.some((v) => v !== undefined && v !== false)) {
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
    (s) =>
      s.startsWith('auth.web3.') || ['auth.oauth_server', 'auth.saml', 'auth.passkey'].includes(s),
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
  const site = auth['site_url'];
  if (site !== undefined && !(typeof site === 'string' && LOOPBACK.test(site))) {
    findings.push(`${where}: [auth] site_url must be an address of this machine`);
  }
  // The CLI also takes one comma-separated string, or env(...): only a list of literal entries can be judged.
  const redirects = auth['additional_redirect_urls'] ?? [];
  if (!Array.isArray(redirects)) {
    findings.push(`${where}: [auth] additional_redirect_urls must be a list of exact entries`);
  }
  for (const entry of Array.isArray(redirects) ? redirects : []) {
    if (typeof entry !== 'string' || GLOB.test(entry) || entry.includes('env(')) {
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

/** Each gives Auth variables, or a settings file, that the environment map does not show. */
const OTHER_SOURCES = [
  'env_file',
  'extends',
  'command',
  'entrypoint',
  'volumes',
  'configs',
  'secrets',
];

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
  if (merged || OTHER_SOURCES.some((key) => document.hasIn(['services', service, key]))) {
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
/**
 * The settings Auth has today, each either judged below or harmless to how a member signs in. GoTrue reads many
 * more (other issuers of ID tokens, token rotation, admin roles): a new name fails here until it is reviewed.
 * The rules below that name a setting not listed here keep their own message.
 */
const KNOWN_SETTINGS = new Set([
  'API_EXTERNAL_URL',
  'GOTRUE_API_HOST',
  'GOTRUE_API_PORT',
  'GOTRUE_DB_DATABASE_URL',
  'GOTRUE_DB_DRIVER',
  'GOTRUE_DB_MAX_IDLE_POOL_SIZE',
  'GOTRUE_DB_MAX_POOL_SIZE',
  'GOTRUE_DISABLE_SIGNUP',
  'GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED',
  'GOTRUE_EXTERNAL_AZURE_CLIENT_ID',
  'GOTRUE_EXTERNAL_AZURE_ENABLED',
  'GOTRUE_EXTERNAL_AZURE_REDIRECT_URI',
  'GOTRUE_EXTERNAL_AZURE_SECRET',
  'GOTRUE_EXTERNAL_AZURE_URL',
  'GOTRUE_EXTERNAL_EMAIL_ENABLED',
  'GOTRUE_EXTERNAL_KEYCLOAK_CLIENT_ID',
  'GOTRUE_EXTERNAL_KEYCLOAK_ENABLED',
  'GOTRUE_EXTERNAL_KEYCLOAK_REDIRECT_URI',
  'GOTRUE_EXTERNAL_KEYCLOAK_SECRET',
  'GOTRUE_EXTERNAL_KEYCLOAK_URL',
  'GOTRUE_EXTERNAL_PHONE_ENABLED',
  'GOTRUE_HOOK_BEFORE_USER_CREATED_ENABLED',
  'GOTRUE_HOOK_BEFORE_USER_CREATED_URI',
  'GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_ENABLED',
  'GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_URI',
  'GOTRUE_JWT_ADMIN_ROLES',
  'GOTRUE_JWT_AUD',
  'GOTRUE_JWT_DEFAULT_GROUP_NAME',
  'GOTRUE_JWT_EXP',
  'GOTRUE_JWT_ISSUER',
  'GOTRUE_JWT_KEYS',
  'GOTRUE_JWT_SECRET',
  // How much Auth logs: no sign-in rule depends on it.
  'GOTRUE_LOG_LEVEL',
  'GOTRUE_MAILER_AUTOCONFIRM',
  'GOTRUE_MAILER_URLPATHS_CONFIRMATION',
  'GOTRUE_MAILER_URLPATHS_EMAIL_CHANGE',
  'GOTRUE_MAILER_URLPATHS_INVITE',
  'GOTRUE_MAILER_URLPATHS_RECOVERY',
  'GOTRUE_SECURITY_SB_FORWARDED_FOR_ENABLED',
  'GOTRUE_SESSIONS_TIMEBOX',
  'GOTRUE_SITE_URL',
  'GOTRUE_SMS_AUTOCONFIRM',
  'GOTRUE_SMTP_ADMIN_EMAIL',
  'GOTRUE_SMTP_HOST',
  'GOTRUE_SMTP_PASS',
  'GOTRUE_SMTP_PORT',
  'GOTRUE_SMTP_SENDER_NAME',
  'GOTRUE_SMTP_USER',
  'GOTRUE_URI_ALLOW_LIST',
]);
/** Judged by their own rule below, so not reported twice. */
const JUDGED =
  /^GOTRUE_(EXTERNAL_\w+_ENABLED|SECURITY_MANUAL_LINKING_ENABLED|SAML_ENABLED|OAUTH_SERVER_ENABLED|PASSKEY_ENABLED|HOOK_(BEFORE_USER_CREATED|CUSTOM_ACCESS_TOKEN)_(ENABLED|URI))$/;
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
    findings.push(
      `${where}: no ${OTHER_SOURCES.join(', ')} (they give Auth settings this check does not see)`,
    );
  }
  for (const name of Object.keys(env)) {
    if (name.startsWith('<') || KNOWN_SETTINGS.has(name) || JUDGED.test(name)) continue;
    findings.push(
      `${where}: ${name} is a setting this check does not know (review it, then list it)`,
    );
  }
  if ('GOTRUE_JWT_ADMIN_ROLES' in env && env['GOTRUE_JWT_ADMIN_ROLES'] !== 'service_role') {
    findings.push(
      `${where}: GOTRUE_JWT_ADMIN_ROLES must be service_role (it opens Auth's admin API)`,
    );
  }
  // A new member's token takes these: any other value could hand every member a role above their own.
  for (const name of ['GOTRUE_JWT_DEFAULT_GROUP_NAME', 'GOTRUE_JWT_AUD']) {
    if (name in env && env[name] !== 'authenticated') {
      findings.push(`${where}: ${name} must be authenticated`);
    }
  }
  // A literal here would override the .env: a site URL is a redirect permission, and a key in a public
  // repository lets anyone sign tokens.
  for (const [name, source] of [
    ['GOTRUE_SITE_URL', 'SITE_URL'],
    ['GOTRUE_JWT_KEYS', 'JWT_KEYS'],
  ] as const) {
    if (name in env && !new RegExp(`^\\$\\{${source}(:-|:\\?[^}]*)?\\}$`).test(env[name] ?? '')) {
      findings.push(`${where}: ${name} must come from \${${source}} (the .env holds the value)`);
    }
  }
  // The signing secret may come from any *_SECRET variable of the .env: env:check bans the legacy name in our
  // code, so the rule does not spell it.
  const secret = env['GOTRUE_JWT_SECRET'];
  if (secret !== undefined && !/^\$\{[A-Z0-9_]+_SECRET(:\?[^}]*)?\}$/.test(secret)) {
    findings.push(`${where}: GOTRUE_JWT_SECRET must come from a secret variable of the .env`);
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
    ['GOTRUE_EXTERNAL_KEYCLOAK_URL', 'KEYCLOAK_ISSUER_URL'],
    ['GOTRUE_EXTERNAL_AZURE_URL', 'AZURE_TENANT_URL'],
    ['GOTRUE_URI_ALLOW_LIST', 'ADDITIONAL_REDIRECT_URLS'],
    ['GOTRUE_JWT_EXP', 'JWT_EXPIRY'],
  ] as const) {
    if (!new RegExp(`^\\$\\{${source}(:-false|:-|:\\?[^}]*)?\\}$`).test(env[name] ?? '')) {
      findings.push(`${where}: ${name} must come from \${${source}} (the .env holds the value)`);
    }
  }
  if (!/^\$\{GOTRUE_SESSIONS_TIMEBOX(:\?[^}]*)?\}$/.test(env['GOTRUE_SESSIONS_TIMEBOX'] ?? '')) {
    findings.push(`${where}: GOTRUE_SESSIONS_TIMEBOX must be set (the 30-day re-SSO)`);
  }
  return findings;
}

/** The auth values staging.plain.env commits; env-assemble.sh copies them into the host's .env. Each address is
 * on the file's own domain, with staging's app scheme (08 §5.3: a staging build never gets a production code). */
const PLAIN_AUTH: [string, (value: string, domain: string) => boolean, string][] = [
  ['SITE_URL', (v, domain) => v === `https://www.${domain}`, 'https://www.<PUBLIC_BASE_DOMAIN>'],
  [
    'ADDITIONAL_REDIRECT_URLS',
    (v, domain) => {
      const allowed = ['cousj-staging://auth/callback', `https://console.${domain}/auth/callback`];
      return v.split(',').every((entry) => allowed.includes(entry));
    },
    'cousj-staging://auth/callback and https://console.<PUBLIC_BASE_DOMAIN>/auth/callback only',
  ],
  ['JWT_EXPIRY', (v) => v === '3600', '3600'],
  ['GOTRUE_SESSIONS_TIMEBOX', (v) => v === '720h', '720h'],
];

export function stagingPlainFindings(text: string): string[] {
  const where = 'infra/compose/staging.plain.env';
  const read = (name: string): string | undefined =>
    new RegExp(`^${name}=(.*)$`, 'm').exec(text)?.[1]?.trim();
  const domain = read('PUBLIC_BASE_DOMAIN') ?? '<none>';
  return PLAIN_AUTH.flatMap(([name, ok, rule]) => {
    const value = read(name);
    return value !== undefined && ok(value, domain) ? [] : [`${where}: ${name} must be ${rule}`];
  });
}
