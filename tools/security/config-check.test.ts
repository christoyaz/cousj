// B10: the test-only objects never reach staging or production (design 09 §4.3, 08 §7.3). The pgTAP helpers
// (schema `tests`) and pgTAP itself live only inside a test transaction, so a database built from the
// migrations and the seed (a staging-style database) has neither. The check reads that SQL statically and,
// with --db, reads the database itself.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OVERRIDE, UPSTREAM } from '../checks/compose-guard.ts';
import { read, repoRoot } from '../checks/lib/repo.ts';
import {
  composeAuthEnv,
  databaseFindings,
  deployedAuthFindings,
  deployedSqlFiles,
  localAuthFindings,
  parseToml,
  shadowConfigFindings,
  stagingPlainFindings,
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

// B16a part 5: the Supabase Auth rules of 08 §5.3 for the profiles the repository holds. Local and CI run
// supabase/config.toml (keycloak only); staging and production run the compose auth service (upstream's
// compose with our override on top), whose host .env preflight.sh checks and whose live settings smoke.sh
// reads after each deploy.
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

const UPSTREAM_AUTH = `services:
  auth:
    image: supabase/gotrue
    environment:
      GOTRUE_DISABLE_SIGNUP: \${DISABLE_SIGNUP}
      GOTRUE_URI_ALLOW_LIST: \${ADDITIONAL_REDIRECT_URLS}
      GOTRUE_JWT_EXP: \${JWT_EXPIRY}
      GOTRUE_EXTERNAL_EMAIL_ENABLED: \${ENABLE_EMAIL_SIGNUP}
      GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED: \${ENABLE_ANONYMOUS_USERS}
      GOTRUE_MAILER_AUTOCONFIRM: \${ENABLE_EMAIL_AUTOCONFIRM}
      GOTRUE_EXTERNAL_PHONE_ENABLED: \${ENABLE_PHONE_SIGNUP}
      GOTRUE_SMS_AUTOCONFIRM: \${ENABLE_PHONE_AUTOCONFIRM}
  rest:
    image: postgrest/postgrest
`;
const OVERRIDE_AUTH = `services:
  auth:
    environment:
      GOTRUE_EXTERNAL_EMAIL_ENABLED: 'false'
      GOTRUE_EXTERNAL_PHONE_ENABLED: 'false'
      GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED: 'false'
      GOTRUE_MAILER_AUTOCONFIRM: 'false'
      GOTRUE_SMS_AUTOCONFIRM: 'false'
      GOTRUE_EXTERNAL_KEYCLOAK_ENABLED: \${KEYCLOAK_ENABLED:-false}
      GOTRUE_EXTERNAL_AZURE_ENABLED: \${AZURE_ENABLED:-false}
      GOTRUE_EXTERNAL_KEYCLOAK_URL: \${KEYCLOAK_ISSUER_URL:-}
      GOTRUE_EXTERNAL_AZURE_URL: \${AZURE_TENANT_URL:-}
      GOTRUE_HOOK_BEFORE_USER_CREATED_ENABLED: 'true'
      GOTRUE_HOOK_BEFORE_USER_CREATED_URI: pg-functions://postgres/private/hook_before_user_created
      GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_ENABLED: 'true'
      GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_URI: pg-functions://postgres/private/hook_custom_access_token
      GOTRUE_SESSIONS_TIMEBOX: \${GOTRUE_SESSIONS_TIMEBOX:?}
`;

describe('composeAuthEnv: the auth service environment as Compose merges it', () => {
  it('takes upstream, then the override key by key', () => {
    const env = composeAuthEnv(UPSTREAM_AUTH, OVERRIDE_AUTH);
    expect(env['GOTRUE_DISABLE_SIGNUP']).toBe('${DISABLE_SIGNUP}');
    expect(env['GOTRUE_EXTERNAL_EMAIL_ENABLED']).toBe('false');
    expect(env['GOTRUE_EXTERNAL_KEYCLOAK_ENABLED']).toBe('${KEYCLOAK_ENABLED:-false}');
  });

  it('reads the list form of environment too', () => {
    const env = composeAuthEnv(
      'services:\n  auth:\n    environment:\n      - GOTRUE_A=1\n      - GOTRUE_B\n',
      'services: {}\n',
    );
    expect(env).toEqual({ GOTRUE_A: '1', GOTRUE_B: '' });
  });
});

const OTHER =
  'compose auth: no env_file, extends, command, entrypoint, volumes, configs, secrets (they give Auth settings this check does not see)';

describe('deployedAuthFindings: the staging and production auth service (08 §5.1, §5.3)', () => {
  // Compose also reads a tagged merge key, and a plain one in a YAML 1.1 file.
  it.each([
    ['', '!!merge <<: *more'],
    ['%YAML 1.1\n---\n', '<<: *more'],
  ])('refuses the merge key %j %s', (header, key) => {
    const override = `${header}x-more: &more\n  env_file: /opt/cousj/.env\n${OVERRIDE_AUTH.replace(
      /^( +)environment:/m,
      `$1${key}\n$1environment:`,
    )}`;
    expect(deployedAuthFindings(composeAuthEnv(UPSTREAM_AUTH, override))).toContain(OTHER);
  });

  // Targeted check (low 4): a merge key or an alias on the service brings keys in unseen.
  it('refuses a merge key on the auth service', () => {
    const override = `x-more: &more\n  env_file: /opt/cousj/.env\n${OVERRIDE_AUTH.replace(
      /^( +)environment:/m,
      '$1<<: *more\n$1environment:',
    )}`;
    expect(deployedAuthFindings(composeAuthEnv(UPSTREAM_AUTH, override))).toEqual([OTHER]);
  });

  // Second review (low 3): both put variables on Auth that the environment map does not show.
  it('refuses env_file and extends on the auth service', () => {
    for (const extra of [
      'env_file: /opt/cousj/.env',
      'extends: { file: other.yml, service: auth }',
    ]) {
      const override = OVERRIDE_AUTH.replace(/^( +)environment:/m, `$1${extra}\n$1environment:`);
      expect(deployedAuthFindings(composeAuthEnv(UPSTREAM_AUTH, override))).toEqual([OTHER]);
    }
  });

  it('passes the override as built', () => {
    expect(deployedAuthFindings(composeAuthEnv(UPSTREAM_AUTH, OVERRIDE_AUTH))).toEqual([]);
  });

  it('refuses sign-up switches left to the .env, another provider, linking, SAML and a missing hook', () => {
    const env = {
      ...composeAuthEnv(UPSTREAM_AUTH, OVERRIDE_AUTH),
      GOTRUE_EXTERNAL_EMAIL_ENABLED: '${ENABLE_EMAIL_SIGNUP}',
      GOTRUE_SMS_AUTOCONFIRM: 'true',
      GOTRUE_EXTERNAL_GOOGLE_ENABLED: '${GOOGLE_ENABLED}',
      GOTRUE_EXTERNAL_GITHUB_ENABLED: 'false',
      GOTRUE_SECURITY_MANUAL_LINKING_ENABLED: 'true',
      GOTRUE_SAML_ENABLED: '${SAML_ENABLED}',
      GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_URI:
        'pg-functions://postgres/public/custom_access_token_hook',
    };
    delete (env as Record<string, string>)['GOTRUE_SESSIONS_TIMEBOX'];
    expect(deployedAuthFindings(env)).toEqual([
      "compose auth: GOTRUE_EXTERNAL_EMAIL_ENABLED must be 'false' in the override (SSO only, whatever the .env says)",
      "compose auth: GOTRUE_SMS_AUTOCONFIRM must be 'false' in the override (SSO only, whatever the .env says)",
      'compose auth: GOTRUE_EXTERNAL_GOOGLE_ENABLED must not be set (staging and production sign in with keycloak or azure only)',
      "compose auth: GOTRUE_SECURITY_MANUAL_LINKING_ENABLED must be absent or 'false' (one identity per member)",
      "compose auth: GOTRUE_SAML_ENABLED must be absent or 'false' (SSO through the OIDC provider only)",
      'compose auth: GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN must be on with pg-functions://postgres/private/hook_custom_access_token',
      'compose auth: GOTRUE_SESSIONS_TIMEBOX must be set (the 30-day re-SSO)',
    ]);
  });

  // Review round 1 (low 4): a merge key, an alias or a Compose tag in the environment is refused, not guessed.
  it('refuses an auth environment it cannot merge plainly', () => {
    const env = composeAuthEnv(
      UPSTREAM_AUTH,
      OVERRIDE_AUTH.replace('    environment:\n', '    environment: !override\n'),
    );
    expect(deployedAuthFindings(env)).toContain(
      'compose auth: the environment must be a plain map (no !override, !reset, alias or merge key)',
    );
    const merged = composeAuthEnv(
      UPSTREAM_AUTH,
      OVERRIDE_AUTH.replace("      GOTRUE_SMS_AUTOCONFIRM: 'false'\n", '      <<: *defaults\n'),
    );
    expect(deployedAuthFindings(merged)).toContain(
      'compose auth: the environment must be a plain map (no !override, !reset, alias or merge key)',
    );
  });

  // Security review (low 3): a tag on one value (`!reset 'false'` drops the key in Compose) is refused too.
  it('refuses a tagged value in the auth environment', () => {
    const env = composeAuthEnv(
      UPSTREAM_AUTH,
      OVERRIDE_AUTH.replace(
        "GOTRUE_EXTERNAL_EMAIL_ENABLED: 'false'",
        "GOTRUE_EXTERNAL_EMAIL_ENABLED: !reset 'false'",
      ),
    );
    expect(deployedAuthFindings(env)).toContain(
      'compose auth: the environment must be a plain map (no !override, !reset, alias or merge key)',
    );
  });

  // Security review (note): the auth service reads the .env names preflight.sh checks, not other values.
  it('refuses an auth service cut off from the .env values', () => {
    const env = {
      ...composeAuthEnv(UPSTREAM_AUTH, OVERRIDE_AUTH),
      GOTRUE_URI_ALLOW_LIST: 'cousj-staging://**',
      GOTRUE_JWT_EXP: '86400',
      GOTRUE_EXTERNAL_AZURE_ENABLED: '${AZURE_ENABLED:-true}',
      GOTRUE_EXTERNAL_KEYCLOAK_ENABLED: 'true',
    };
    expect(deployedAuthFindings(env)).toEqual([
      'compose auth: GOTRUE_EXTERNAL_KEYCLOAK_ENABLED must come from ${KEYCLOAK_ENABLED} (the .env holds the value)',
      'compose auth: GOTRUE_EXTERNAL_AZURE_ENABLED must come from ${AZURE_ENABLED} (the .env holds the value)',
      'compose auth: GOTRUE_URI_ALLOW_LIST must come from ${ADDITIONAL_REDIRECT_URLS} (the .env holds the value)',
      'compose auth: GOTRUE_JWT_EXP must come from ${JWT_EXPIRY} (the .env holds the value)',
    ]);
  });

  it('passes the committed compose files', () => {
    expect(deployedAuthFindings(composeAuthEnv(read(UPSTREAM), read(OVERRIDE)))).toEqual([]);
  });
});

// Review round 1: other keys and other forms that turn a way in on, or move where Auth looks, and passed.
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

describe('compose auth: nothing the check has not judged', () => {
  const committed = (): Record<string, string> => composeAuthEnv(read(UPSTREAM), read(OVERRIDE));

  it.each([
    ['GOTRUE_EXTERNAL_ALLOWED_ID_TOKEN_ISSUERS', 'https://evil.test'],
    ['GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED', 'false'],
    ['GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL', '99999'],
  ])('refuses the setting %s, which it does not know', (name, value) => {
    expect(deployedAuthFindings({ ...committed(), [name]: value }).join('\n')).toContain(name);
  });

  it.each([
    ['GOTRUE_EXTERNAL_KEYCLOAK_URL', 'https://evil.test/realms/x'],
    ['GOTRUE_EXTERNAL_AZURE_URL', 'https://login.microsoftonline.com/common'],
    ['GOTRUE_JWT_ADMIN_ROLES', 'authenticated'],
    ['GOTRUE_SESSIONS_TIMEBOX', '${GOTRUE_SESSIONS_TIMEBOX:+87600h}'],
  ])('refuses another value of %s', (name, value) => {
    expect(deployedAuthFindings({ ...committed(), [name]: value }).join('\n')).toContain(name);
  });

  it.each(['command', 'entrypoint', 'volumes', 'configs', 'secrets'])(
    'refuses %s on the auth service, which could give Auth a settings file',
    (key) => {
      const override = OVERRIDE_AUTH.replace(/^( +)environment:/m, `$1${key}: [x]\n$1environment:`);
      expect(deployedAuthFindings(composeAuthEnv(UPSTREAM_AUTH, override))).not.toEqual([]);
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

describe('compose auth: the values of settings the check knows', () => {
  const withOverride = (line: string): string[] => {
    const override = OVERRIDE_AUTH.replace(/^( +)environment:\n/m, `$1environment:\n$1  ${line}\n`);
    return deployedAuthFindings(composeAuthEnv(UPSTREAM_AUTH, override));
  };

  it.each([
    'GOTRUE_JWT_DEFAULT_GROUP_NAME: service_role',
    'GOTRUE_JWT_AUD: service_role',
    'GOTRUE_SITE_URL: https://other.example.test',
    'GOTRUE_JWT_SECRET: a-literal-in-a-public-repository',
    'GOTRUE_JWT_SECRET: ${SUPABASE_PUBLISHABLE_KEY}',
    "GOTRUE_JWT_KEYS: '[literal]'",
    "GOTRUE_HOOK_SEND_EMAIL_ENABLED: 'true'",
    'GOTRUE_HOOK_AFTER_USER_CREATED_URI: https://other.example.test/h',
  ])('refuses %s', (line) => {
    expect(withOverride(line)).toEqual([expect.stringContaining(line.split(':')[0] ?? '')]);
  });

  it.each([
    'GOTRUE_JWT_DEFAULT_GROUP_NAME: authenticated',
    'GOTRUE_JWT_AUD: authenticated',
    'GOTRUE_SITE_URL: ${SITE_URL}',
    'GOTRUE_JWT_SECRET: ${SIGNING_SECRET:?set it}',
    'GOTRUE_JWT_KEYS: ${JWT_KEYS:-}',
    'GOTRUE_LOG_LEVEL: error',
  ])('accepts %s', (line) => {
    expect(withOverride(line)).toEqual([]);
  });
});

describe('staging.plain.env: the auth values committed for staging', () => {
  const committed = (): string => read('infra/compose/staging.plain.env');

  it('passes the committed file', () => {
    expect(stagingPlainFindings(committed())).toEqual([]);
  });

  it.each([
    ['ADDITIONAL_REDIRECT_URLS', 'cousj-staging://**'],
    [
      'ADDITIONAL_REDIRECT_URLS',
      'https://console.example.test/auth/callback,https://*.example.test/x',
    ],
    ['ADDITIONAL_REDIRECT_URLS', 'http://console.example.test/auth/callback'],
    ['SITE_URL', 'https://*.example.test'],
    ['SITE_URL', 'http://www.example.test'],
    ['SITE_URL', 'https://www.example.test'],
    ['ADDITIONAL_REDIRECT_URLS', 'https://console.example.test/auth/callback'],
    ['ADDITIONAL_REDIRECT_URLS', 'cousj://auth/callback'],
    ['JWT_EXPIRY', '604800'],
    ['GOTRUE_SESSIONS_TIMEBOX', '87600h'],
  ])('refuses %s=%s', (name, value) => {
    const line = new RegExp(`^${name}=.*$`, 'm');
    expect(committed()).toMatch(line);
    expect(stagingPlainFindings(committed().replace(line, `${name}=${value}`))).toEqual([
      expect.stringContaining(name),
    ]);
  });

  it.each(['ADDITIONAL_REDIRECT_URLS', 'SITE_URL', 'JWT_EXPIRY', 'GOTRUE_SESSIONS_TIMEBOX'])(
    'refuses a file without %s',
    (name) => {
      const without = committed().replace(new RegExp(`^${name}=.*$`, 'm'), '');
      expect(stagingPlainFindings(without)).toEqual([expect.stringContaining(name)]);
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
