// The configuration reference's sources beyond .env.example (design 09 §9.3, ADD-DOC-CONF): the GUCs
// deploy.sh sets, the compose profiles, the Caddyfile variables, the profiles production refuses and the
// EAS build profiles. Each reader works on the text it is given; the last block holds the real files to
// their reading, so a setting added to a source cannot be missed by the reference.
import { describe, expect, it } from 'vitest';
import {
  generateConfigReference,
  composeServicesWithoutProfile,
  parseCaddyVariables,
  parseComposeProfiles,
  parseEasProfiles,
  parseGucs,
  parseProductionRefusedProfiles,
} from './config.ts';
import { read, walk } from '../checks/lib/repo.ts';

describe('parseGucs', () => {
  const sh = [
    'app_env="$(env_get APP_ENV)"',
    'providers="$(env_get AUTH_ALLOWED_PROVIDERS)"',
    `psql_as supabase_admin -c "alter database postgres set log_min_messages = 'log'"`,
    "alter database postgres set app.env = :'app_env';",
    "alter database postgres set app.auth_allowed_providers = :'providers';",
    "-- alter database postgres set app.commented = :'x';",
  ].join('\n');

  it('names each setting and where its value comes from', () => {
    expect(parseGucs(sh)).toEqual([
      { name: 'log_min_messages', source: 'fixed value `log`' },
      { name: 'app.env', source: 'the host environment file: `APP_ENV`' },
      {
        name: 'app.auth_allowed_providers',
        source: 'the host environment file: `AUTH_ALLOWED_PROVIDERS`',
      },
    ]);
  });

  it('reads other spellings of the statement and other scopes', () => {
    const odd = [
      `ALTER DATABASE "postgres" SET app.a TO 'x';`,
      `alter role authenticated set app.b = 'y';`,
      `alter system set app.c = 'z';`,
    ].join('\n');
    expect(parseGucs(odd).map((g) => g.name)).toEqual(['app.a', 'app.b', 'app.c']);
  });

  it('says so when a variable has no readable origin', () => {
    expect(parseGucs("alter database postgres set app.x = :'nope';")).toEqual([
      { name: 'app.x', source: 'a deploy.sh variable (`nope`)' },
    ]);
  });
});

describe('parseComposeProfiles', () => {
  const yml = [
    'services:',
    '  db:',
    '    image: x',
    '    profiles: [core]',
    '  caddy:',
    '    profiles: [edge]',
    '  keycloak:',
    '    profiles: [idp-dev, extra]',
    '  # profiles: [commented]',
  ].join('\n');

  it('reads block lists, quoted names and a trailing comment on a service key', () => {
    const odd = [
      'services:',
      '  a: # the first',
      '    profiles:',
      '      - backup',
      "      - 'quoted'",
      '  b:',
      '    image: y',
    ].join('\n');
    expect(parseComposeProfiles(odd)).toEqual([
      { profile: 'backup', services: ['a'] },
      { profile: 'quoted', services: ['a'] },
    ]);
    expect(composeServicesWithoutProfile(odd)).toEqual(['b']);
  });

  it('lists each profile with its services, sorted', () => {
    expect(parseComposeProfiles(yml)).toEqual([
      { profile: 'core', services: ['db'] },
      { profile: 'edge', services: ['caddy'] },
      { profile: 'extra', services: ['keycloak'] },
      { profile: 'idp-dev', services: ['keycloak'] },
    ]);
  });
});

describe('parseProductionRefusedProfiles', () => {
  it('reads the loop of the production branch', () => {
    const sh = [
      'if [[ "$app_env" == production ]]; then',
      '  for profile in idp-dev waf; do',
      '    x',
      '  done',
      'fi',
    ].join('\n');
    expect(parseProductionRefusedProfiles(sh)).toEqual(['idp-dev', 'waf']);
  });
  it('is empty when there is no such loop', () => {
    expect(parseProductionRefusedProfiles('echo hi')).toEqual([]);
  });
});

describe('parseCaddyVariables', () => {
  it('reads a variable with a default', () => {
    expect(parseCaddyVariables([{ file: 'a', text: 'x {$A:600}' }])).toEqual([
      { name: 'A', files: ['a'] },
    ]);
  });

  it('lists each variable once with the files that use it', () => {
    const files = [
      { file: 'a.tmpl', text: 'x {$B} {$A}\n# {$A}' },
      { file: 'sites/b.caddy', text: 'y {$A}' },
    ];
    expect(parseCaddyVariables(files)).toEqual([
      { name: 'A', files: ['a.tmpl', 'sites/b.caddy'] },
      { name: 'B', files: ['a.tmpl'] },
    ]);
  });
});

describe('parseEasProfiles', () => {
  it('reads distribution, APP_ENV and the Android build type', () => {
    const json = JSON.stringify({
      build: {
        e2e: { distribution: 'internal', env: { APP_ENV: 'e2e' }, android: { buildType: 'apk' } },
        production: { env: { APP_ENV: 'production' } },
      },
    });
    expect(parseEasProfiles(json)).toEqual([
      { profile: 'e2e', appEnv: 'e2e', distribution: 'internal', androidBuild: 'apk' },
      {
        profile: 'production',
        appEnv: 'production',
        distribution: 'store',
        androidBuild: 'default',
      },
    ]);
  });
});

describe('the real sources', () => {
  const md = generateConfigReference();
  const deploy = read('infra/scripts/deploy.sh');

  it('lists every GUC deploy.sh sets', () => {
    // A second, cruder count: every non-comment line that alters a database, role or system and says `set`.
    const lines = deploy.split('\n').filter((l) => !/^\s*(?:#|--)/.test(l));
    const count = lines.filter((l) =>
      /alter\s+(?:database|role|system)\b.*\bset\b/i.test(l),
    ).length;
    expect(count).toBeGreaterThan(0);
    expect(parseGucs(deploy)).toHaveLength(count);
    for (const { name } of parseGucs(deploy)) expect(md).toContain(`| \`${name}\` |`);
  });

  it('lists every compose profile, and the compose file gives every service one', () => {
    const yml = read('infra/compose/docker-compose.cousj.yml');
    const block = /^services:\n([\s\S]*?)(?:^\S|(?![\s\S]))/m.exec(yml)?.[1] ?? '';
    const serviceCount = (block.match(/^ {2}[a-z][a-z0-9_-]*:/gm) ?? []).length;
    expect(serviceCount).toBeGreaterThan(5);
    expect(composeServicesWithoutProfile(yml)).toEqual([]);
    expect(parseComposeProfiles(yml).flatMap((p) => p.services)).toHaveLength(
      new Set(parseComposeProfiles(yml).flatMap((p) => p.services)).size,
    );
    expect(new Set(parseComposeProfiles(yml).flatMap((p) => p.services)).size).toBe(serviceCount);
    for (const { profile } of parseComposeProfiles(yml)) expect(md).toContain(`| \`${profile}\` |`);
  });

  it('lists every Caddyfile variable, counted a second way', () => {
    const names = new Set<string>();
    for (const file of walk('infra/caddy').filter((f) => /\.(?:caddy|tmpl)$|Caddyfile$/.test(f)))
      for (const line of read(file).split('\n'))
        if (!/^\s*#/.test(line))
          for (const m of line.matchAll(/\{\$(\w+)/g)) names.add(m[1] as string);
    expect(names.size).toBeGreaterThan(5);
    const files = walk('infra/caddy')
      .filter((f) => /\.(?:caddy|tmpl)$|Caddyfile$/.test(f))
      .map((file) => ({ file, text: read(file) }));
    expect(new Set(parseCaddyVariables(files).map((v) => v.name))).toEqual(names);
    for (const name of names) expect(md).toContain(`| \`${name}\` |`);
    expect(md).toContain('| `PUBLIC_BASE_DOMAIN` | `infra/caddy/Caddyfile.tmpl`');
  });

  it('says that lib/common.sh adds the routing profile, and that it does', () => {
    expect(read('infra/scripts/lib/common.sh')).toMatch(/COMPOSE_PROFILES="\$profiles,routing"/);
    expect(md).toContain('`lib/common.sh` adds it');
  });

  it('names the profiles production refuses, from preflight', () => {
    const refused = parseProductionRefusedProfiles(read('infra/scripts/preflight.sh'));
    expect(refused).toEqual(expect.arrayContaining(['idp-dev', 'mockwallet', 'waf']));
    expect(md).toMatch(/\| `idp-dev` \|[^\n]*refused/);
  });

  it('lists the four EAS profiles and never a value of a secret', () => {
    for (const p of ['development', 'e2e', 'staging', 'production'])
      expect(md).toContain(`| \`${p}\` |`);
    expect(md).not.toMatch(/(?:KEY|TOKEN|SECRET|PASSWORD)=\S/);
  });
});
