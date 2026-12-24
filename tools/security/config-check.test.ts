// B10: the test-only objects never reach staging or production (design 09 §4.3, 08 §7.3). The pgTAP helpers
// (schema `tests`) and pgTAP itself live only inside a test transaction, so a database built from the
// migrations and the seed (a staging-style database) has neither. The check reads that SQL statically and,
// with --db, reads the database itself.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { read, repoRoot } from '../checks/lib/repo.ts';
import {
  databaseFindings,
  deployedSqlFiles,
  localAuthFindings,
  parseToml,
  shadowConfigFindings,
  staticFindings,
} from './config-check.ts';

describe('staticFindings: the SQL that reaches a deployed database', () => {
  it('refuses a migration or seed that creates schema tests, uses it or installs a test extension', () => {
    expect(
      staticFindings([
        { path: 'a.sql', text: 'create schema tests;' },
        { path: 'b.sql', text: 'CREATE SCHEMA IF NOT EXISTS "tests";' },
        { path: 'c.sql', text: 'select tests.authenticate_as($$U-DRV$$);' },
        { path: 'd.sql', text: 'create extension if not exists pgtap with schema extensions;' },
        { path: 'e.sql', text: 'create extension "basejump-supabase_test_helpers";' },
      ]),
    ).toEqual([
      'a.sql: creates schema tests (test helpers are installed only inside a test transaction)',
      'b.sql: creates schema tests (test helpers are installed only inside a test transaction)',
      'c.sql: uses schema tests (test helpers are installed only inside a test transaction)',
      'd.sql: installs pgtap (a test extension)',
      'e.sql: installs basejump-supabase_test_helpers (a test extension)',
    ]);
  });

  it('ignores comments and other schemas whose name contains tests', () => {
    expect(
      staticFindings([
        {
          path: 'a.sql',
          text: '-- create schema tests is never done here\ncreate schema contests;',
        },
        { path: 'b.sql', text: 'select private.latests.x; select 1 from mytests.t;' },
      ]),
    ).toEqual([]);
  });

  it('passes on the committed migrations and seed', () => {
    const files = deployedSqlFiles();
    expect(files.some((file) => file.path.startsWith('supabase/migrations/'))).toBe(true);
    expect(staticFindings(files)).toEqual([]);
  });
});

describe('databaseFindings: a database after the migrations (and after a test run)', () => {
  it('passes without schema tests and without pgtap', () => {
    expect(databaseFindings({ schemas: ['public', 'private'], extensions: ['postgis'] })).toEqual(
      [],
    );
  });

  it('fails when schema tests or pgtap is present', () => {
    expect(databaseFindings({ schemas: ['public', 'tests'], extensions: ['pgtap'] })).toEqual([
      'schema tests exists in the database (test helpers must never persist)',
      'extension pgtap is installed in the database (a test extension)',
    ]);
  });
});

describe('deployedSqlFiles', () => {
  it('reads the migrations in order, then supabase/seed.sql when it exists', () => {
    const root = mkdtempSync(join(tmpdir(), 'b10-conf-'));
    mkdirSync(join(root, 'supabase/migrations'), { recursive: true });
    writeFileSync(join(root, 'supabase/migrations/2_b.sql'), 'select 2;');
    writeFileSync(join(root, 'supabase/migrations/1_a.sql'), 'select 1;');
    writeFileSync(join(root, 'supabase/migrations/README.md'), 'not sql');
    expect(deployedSqlFiles(root).map((file) => file.path)).toEqual([
      'supabase/migrations/1_a.sql',
      'supabase/migrations/2_b.sql',
    ]);
    writeFileSync(join(root, 'supabase/seed.sql'), 'create schema tests;');
    expect(staticFindings(deployedSqlFiles(root))).toEqual([
      'supabase/seed.sql: creates schema tests (test helpers are installed only inside a test transaction)',
    ]);
    rmSync(root, { recursive: true, force: true });
  });
});

// B16a part 5: the Supabase Auth rules of 08 §5.3 on supabase/config.toml, which local and CI run (keycloak
// only). The launcher reads the committed file on every pull request.
const LOCAL_TOML = `
[auth]
enabled = true
additional_redirect_urls = ["https://127.0.0.1:3000", "cousj-dev://auth/callback"] # exact entries
jwt_expiry = 3600
enable_refresh_token_rotation = true
refresh_token_reuse_interval = 10
enable_signup = true
enable_anonymous_sign_ins = false
enable_manual_linking = false

[auth.email]
enable_signup = false

[auth.sms]
enable_signup = false

[auth.hook.before_user_created]
enabled = true
uri = "pg-functions://postgres/private/hook_before_user_created"

[auth.hook.custom_access_token]
enabled = true
uri = 'pg-functions://postgres/private/hook_custom_access_token'

[auth.external.apple]
enabled = false

[auth.external.keycloak]
enabled = true
url = "http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev"

[auth.web3.solana]
enabled = false

[auth.third_party.firebase]
enabled = false
`;

describe('parseToml: the subset supabase/config.toml uses', () => {
  it('reads sections, strings, numbers, booleans and arrays, and drops comments', () => {
    const toml = parseToml(LOCAL_TOML);
    expect(toml['auth']?.['additional_redirect_urls']).toEqual([
      'https://127.0.0.1:3000',
      'cousj-dev://auth/callback',
    ]);
    expect(toml['auth']?.['jwt_expiry']).toBe(3600);
    expect(toml['auth.email']?.['enable_signup']).toBe(false);
    expect(toml['auth.hook.custom_access_token']?.['uri']).toBe(
      'pg-functions://postgres/private/hook_custom_access_token',
    );
    expect(parseToml('[a]\nlist = [\n  "x", # one\n  "y#z",\n]\n')['a']?.['list']).toEqual([
      'x',
      'y#z',
    ]);
  });
});

describe('localAuthFindings: supabase/config.toml, the local and CI profile (08 §5.1, §5.3)', () => {
  it('passes the rules of 08 §5.3 with keycloak as the one provider', () => {
    expect(localAuthFindings(LOCAL_TOML)).toEqual([]);
  });

  // Second review (low 2): `env(...)` or a string is read by the CLI, so only a plain false is off.
  it('counts a provider or web3 switch that is not exactly false as on', () => {
    const text = LOCAL_TOML.replace(
      '[auth.external.apple]\nenabled = false',
      '[auth.external.apple]\nenabled = "env(APPLE)"',
    ).replace('[auth.web3.solana]\nenabled = false', '[auth.web3.solana]\nenabled = "true"');
    expect(localAuthFindings(text)).toEqual([
      'supabase/config.toml: provider apple is enabled (local and CI sign in with keycloak only)',
      'supabase/config.toml: [auth.web3.solana] must be off (SSO only)',
    ]);
  });

  it('refuses another provider, e-mail, phone or anonymous sign-up, manual linking and a third-party issuer', () => {
    const text = LOCAL_TOML.replace(
      '[auth.external.apple]\nenabled = false',
      '[auth.external.apple]\nenabled = true',
    )
      .replace('[auth.email]\nenable_signup = false', '[auth.email]\nenable_signup = true')
      .replace('[auth.sms]\nenable_signup = false', '[auth.sms]\nenable_signup = true')
      .replace('enable_anonymous_sign_ins = false', 'enable_anonymous_sign_ins = true')
      .replace('enable_manual_linking = false', 'enable_manual_linking = true')
      .replace(
        '[auth.third_party.firebase]\nenabled = false',
        '[auth.third_party.firebase]\nenabled = true',
      )
      .replace('[auth.web3.solana]\nenabled = false', '[auth.web3.solana]\nenabled = true');
    expect(localAuthFindings(text)).toEqual([
      'supabase/config.toml: provider apple is enabled (local and CI sign in with keycloak only)',
      'supabase/config.toml: [auth.email] enable_signup must be false (SSO only)',
      'supabase/config.toml: [auth.sms] enable_signup must be false (SSO only)',
      'supabase/config.toml: [auth] enable_anonymous_sign_ins must be false (SSO only)',
      'supabase/config.toml: [auth] enable_manual_linking must be false (one identity per member)',
      'supabase/config.toml: [auth.third_party.firebase] must be off (only our own Auth issues tokens)',
      'supabase/config.toml: [auth.web3.solana] must be off (SSO only)',
    ]);
  });

  it('refuses no provider, a changed token lifetime or rotation, a wildcard redirect and a missing hook', () => {
    const text = LOCAL_TOML.replace(
      '[auth.external.keycloak]\nenabled = true',
      '[auth.external.keycloak]\nenabled = false',
    )
      .replace('jwt_expiry = 3600', 'jwt_expiry = 86400')
      .replace('enable_refresh_token_rotation = true', 'enable_refresh_token_rotation = false')
      .replace('refresh_token_reuse_interval = 10', 'refresh_token_reuse_interval = 600')
      .replace('"cousj-dev://auth/callback"', '"cousj-dev://**"')
      .replace('hook_before_user_created"', 'other_hook"')
      .replace(
        '[auth.hook.custom_access_token]\nenabled = true',
        '[auth.hook.custom_access_token]\nenabled = false',
      );
    expect(localAuthFindings(text)).toEqual([
      'supabase/config.toml: provider keycloak must be enabled (local and CI sign in with keycloak only)',
      'supabase/config.toml: [auth] jwt_expiry must be 3600',
      'supabase/config.toml: [auth] enable_refresh_token_rotation must be true',
      'supabase/config.toml: [auth] refresh_token_reuse_interval must be 10',
      'supabase/config.toml: [auth] additional_redirect_urls must hold exact entries (no wildcard): cousj-dev://**',
      'supabase/config.toml: [auth.hook.before_user_created] must be on with pg-functions://postgres/private/hook_before_user_created',
      'supabase/config.toml: [auth.hook.custom_access_token] must be on with pg-functions://postgres/private/hook_custom_access_token',
    ]);
  });

  // Review round 1 (low 6): a line the subset parser cannot read is refused, never read as "off".
  it('refuses an auth line it cannot read, such as a quoted key', () => {
    expect(
      localAuthFindings(
        LOCAL_TOML.replace(
          '[auth.external.apple]\nenabled = false',
          '[auth.external.apple]\n"enabled" = true',
        ),
      ),
    ).toEqual(['supabase/config.toml: [auth.external.apple] cannot be read: "enabled" = true']);
  });

  // Security review (low 2): TOML allows spaces around a header's dots; an odd header is refused.
  it('reads spaced section headers and refuses headers it cannot read', () => {
    expect(
      localAuthFindings(`${LOCAL_TOML}\n[ auth . external . github ]\nenabled = true\n`),
    ).toEqual([
      'supabase/config.toml: provider github is enabled (local and CI sign in with keycloak only)',
    ]);
    expect(localAuthFindings(`${LOCAL_TOML}\n[auth.external."github"]\nenabled = true\n`)).toEqual([
      'supabase/config.toml: section [auth.external."github"] cannot be read',
    ]);
  });

  it('passes on the committed supabase/config.toml', () => {
    expect(localAuthFindings(readFileSync(join(repoRoot, 'supabase/config.toml'), 'utf8'))).toEqual(
      [],
    );
  });
});

describe('config.toml: the newer keys and forms the CLI also reads', () => {
  const found = (from: string, to: string): string[] => {
    expect(LOCAL_TOML).toContain(from);
    return localAuthFindings(LOCAL_TOML.replace(from, to));
  };

  it.each(['email', 'sms'])(
    'refuses [auth.%s] enabled, the newer name of enable_signup',
    (kind) => {
      const section = `[auth.${kind}]\nenable_signup = false`;
      expect(found(section, `${section}\nenabled = true`)).not.toEqual([]);
      expect(found(section, `[auth.${kind}]\nenabled = false`)).toEqual([]);
    },
  );

  it('refuses passkeys', () => {
    expect(found('[auth.email]', '[auth.passkey]\nenabled = true\n\n[auth.email]')).not.toEqual([]);
  });

  it.each([
    ['["auth".external.google]\nenabled = true'],
    ["['auth'.external.google]\nenabled = true"],
    ['"auth".enable_manual_linking = true'],
  ])('refuses %j, whose name is quoted', (added) => {
    expect(found('[auth]\n', `${added}\n\n[auth]\n`)).not.toEqual([]);
  });

  it.each(['"https://**"', '"env(REDIRECTS)"', '["env(REDIRECTS)"]'])(
    'refuses redirect entries given as %s',
    (value) => {
      const line = LOCAL_TOML.split('\n').find((l) => l.startsWith('additional_redirect_urls'));
      expect(found(line ?? '-', `additional_redirect_urls = ${value}`)).not.toEqual([]);
    },
  );
});

describe('config.toml: what else the CLI would read', () => {
  it('keeps a header after a string that holds =[', () => {
    const from = '[auth.email]';
    const added =
      "[auth.email.template.invite]\nsubject = 'Code=[x] now'\n[auth.external.github]\nenabled = true\n\n";
    expect(localAuthFindings(LOCAL_TOML.replace(from, `${added}${from}`))).toEqual([
      'supabase/config.toml: provider github is enabled (local and CI sign in with keycloak only)',
    ]);
  });

  it('refuses a site_url that is not this machine', () => {
    const toml = LOCAL_TOML.replace(/^site_url = .*$/m, '');
    const withSite = (url: string): string[] =>
      localAuthFindings(toml.replace('[auth]\n', `[auth]\nsite_url = "${url}"\n`));
    expect(withSite('http://127.0.0.1:3000')).toEqual([]);
    expect(withSite('https://other.example.test')).not.toEqual([]);
    expect(withSite('http://127.0.0.1.other.example.test')).not.toEqual([]);
  });

  it.each(['config.json', 'config.jsonc'])(
    'refuses supabase/%s, which the CLI reads first',
    (name) => {
      const root = mkdtempSync(join(tmpdir(), 'cousj-config-'));
      try {
        mkdirSync(join(root, 'supabase'));
        expect(shadowConfigFindings(root)).toEqual([]);
        writeFileSync(join(root, 'supabase', name), '{}');
        expect(shadowConfigFindings(root)).toEqual([
          `supabase/${name}: the CLI reads it instead of config.toml, which is the file this check judges`,
        ]);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    },
  );
});

describe('config.toml: what the reader cannot follow is refused', () => {
  const GITHUB = '[auth.external.github]\nenabled = true\n\n';
  const added = (before: string): string[] =>
    localAuthFindings(LOCAL_TOML.replace('[auth.email]', `${before}[auth.email]`));

  it.each([
    ['a quoted key holding =[', `[edge_runtime.secrets]\n"X=[" = "a"\n\n${GITHUB}`],
    ['a quoted key holding =[ alone', `[studio]\n"X=[" = "a"\n\n`],
    ['a multi-line basic string', '[studio]\nx = """\nenabled = false\n"""\n\n'],
    ['a multi-line literal string', "[studio]\nx = '''\nenabled = false\n'''\n\n"],
    ['a dotted key outside auth', '[studio]\nx.y = 1\n\n'],
    ['an array that is never closed', '[studio]\nx = [\n\n'],
  ])('refuses %s', (_, text) => {
    expect(added(text)).not.toEqual([]);
  });

  it('still shows the provider after a quoted key holding =[', () => {
    expect(added(`[studio]\n"X=[" = "a"\n\n${GITHUB}`)).toContain(
      'supabase/config.toml: provider github is enabled (local and CI sign in with keycloak only)',
    );
  });

  it('reads the committed file whole', () => {
    expect(localAuthFindings(read('supabase/config.toml'))).toEqual([]);
  });
});
