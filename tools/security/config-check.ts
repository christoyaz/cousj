// The test-only objects never reach a deployed database (design 09 §4.3, 08 §7.3; B10). The pgTAP helpers
// (schema `tests`, supabase/tests/fixtures/helpers.sql) and pgTAP exist only inside a test transaction, so:
// statically, no migration and no seed creates or uses schema `tests` or installs a test extension (what a
// staging or production database is built from); with --db, the local database, read right after
// `supabase db reset` (a staging-style database) and again after a pgTAP run, has neither.
// B16a part 5 adds 08 §5.3's Supabase Auth rules for the local and CI profile (supabase/config.toml, keycloak
// only). The host's .env is checked by infra/scripts/preflight.sh, and Auth's live /auth/v1/settings by
// smoke.sh after each deploy: the host runs no Node.
// The launcher is security/config-check.ts, where the design names it.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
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
