// The local stack's sign-in allow-lists (design 08 §5.1, §5.5; 02 §1.1; B09): the database settings
// app.auth_allowed_providers, app.auth_allowed_tids and app.auth_allowed_email_domains that both auth hooks
// read. Staging and production get theirs from the deploy script (B16). The local values are the realm's:
// the keycloak provider, the fake tenant of personas.json and the two demo domains (01 §8.1). Postgres 17
// lets only a superuser set a custom setting on the database, so neither a migration nor the seed can
// (both run as postgres; proof in the B09 record): this script sets them as supabase_admin inside the CLI's
// database container, then restarts GoTrue so its pooled connections read them. It does nothing when
// the values are already set. `pnpm dev:up` and the idp test suite run it. Local stack only.
// Usage: node tools/keycloak/auth-gucs.ts
import { execFileSync } from 'node:child_process';
import { AUTH_CONTAINER, DB_CONTAINER } from '../checks/lib/containers.ts';
import { FAKE_TENANT, loadPersonas } from './realm.ts';

export { AUTH_CONTAINER, DB_CONTAINER };

/** The three settings, in their order; the doctor checks this same list (the retro review of #80, B01b). */
export const AUTH_GUC_NAMES = [
  'app.auth_allowed_providers',
  'app.auth_allowed_tids',
  'app.auth_allowed_email_domains',
] as const;

export type AuthGucs = Record<(typeof AUTH_GUC_NAMES)[number], string>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** The local allow-lists: the members' tenant and domains in personas.json, never an edge persona's. */
export function localAuthGucs(
  file: { tenant: string; personas: { email: string; refused?: string }[] } = loadPersonas(),
): AuthGucs {
  if (file.tenant !== FAKE_TENANT)
    throw new Error(`personas.json: tenant ${file.tenant} is not the fake one`);
  const domains = [
    ...new Set(
      file.personas
        .filter((persona) => persona.refused === undefined)
        .map((persona) => persona.email.split('@').at(-1)?.toLowerCase() ?? ''),
    ),
  ].sort();
  for (const domain of domains) {
    if (!DOMAIN.test(domain) || !domain.endsWith('.test'))
      throw new Error(`personas.json: "${domain}" is not a .test domain`);
  }
  return {
    'app.auth_allowed_providers': 'keycloak',
    'app.auth_allowed_tids': file.tenant,
    'app.auth_allowed_email_domains': domains.join(','),
  };
}

/** The statements that set them; every value is checked against its shape first, so none is quoted raw. */
export function gucStatements(gucs: AuthGucs): string[] {
  const providers = gucs['app.auth_allowed_providers'].split(',');
  const tids = gucs['app.auth_allowed_tids'].split(',');
  const domains = gucs['app.auth_allowed_email_domains'].split(',');
  if (!providers.every((value) => value === 'keycloak' || value === 'azure'))
    throw new Error('app.auth_allowed_providers: keycloak or azure only');
  if (!tids.every((value) => UUID.test(value)))
    throw new Error('app.auth_allowed_tids: UUIDs only');
  if (!domains.every((value) => DOMAIN.test(value)))
    throw new Error('app.auth_allowed_email_domains: domains only');
  return Object.entries(gucs).map(
    ([name, value]) => `alter database postgres set ${name} = '${value}';`,
  );
}

/** The query that reads the named settings as a new connection sees them, joined by `separator` (SQL). */
export function settingsQuery(names: readonly string[], separator: string): string {
  return `select ${names
    .map((name) => `coalesce(current_setting('${name}', true), '')`)
    .join(` || ${separator} || `)};`;
}

/** The query that reads the values a new connection sees, one per line, in the order of AuthGucs. */
export function readQuery(gucs: AuthGucs): string {
  return settingsQuery(Object.keys(gucs), "E'\\n'");
}

/** Whether the database already holds exactly these values. */
export function upToDate(gucs: AuthGucs, current: string): boolean {
  return current.trim().split(/\r?\n/).join('\n') === Object.values(gucs).join('\n');
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const gucs = localAuthGucs();
  const psql = (sql: string): string =>
    execFileSync(
      'docker',
      [
        'exec',
        DB_CONTAINER,
        'psql',
        '-U',
        'supabase_admin',
        '-d',
        'postgres',
        '-v',
        'ON_ERROR_STOP=1',
        '-XAtqc',
        sql,
      ],
      { encoding: 'utf8' },
    );
  if (upToDate(gucs, psql(readQuery(gucs)))) {
    console.log('auth-gucs: the local allow-lists are set');
    return;
  }
  psql(gucStatements(gucs).join('\n'));
  execFileSync('docker', ['restart', AUTH_CONTAINER], { stdio: 'ignore' });
  for (let attempt = 0; attempt < 60; attempt += 1) {
    // Docker's own health check of the CLI's GoTrue container, read with `docker inspect`: no HTTP
    // request from here (Semgrep's react-insecure-request flagged a plain-http fetch, B09 CI).
    const healthy =
      execFileSync('docker', ['inspect', '--format', '{{.State.Health.Status}}', AUTH_CONTAINER], {
        encoding: 'utf8',
      }).trim() === 'healthy';
    if (healthy) {
      console.log('auth-gucs: set the local allow-lists and restarted GoTrue');
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('auth-gucs: GoTrue did not come back within 60 s');
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
