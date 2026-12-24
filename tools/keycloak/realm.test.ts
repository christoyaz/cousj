// B07: the persona list, the claims contract and the generated Keycloak realm `usj-dev` (design 01 §8.2,
// 08 §5.1–§5.2, 02 §14.2–§14.3). Every person here is fictitious.
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';
import { parseLock } from '../checks/stack-parity.ts';
import { read } from '../checks/lib/repo.ts';
import {
  CLAIMS_SCHEMA_PATH,
  FAKE_TENANT,
  REALM_PATH,
  buildRealm,
  claimsOf,
  loadPersonas,
  realmText,
  type Persona,
} from './realm.ts';

const file = loadPersonas();
const members = file.personas.filter((persona) => persona.refused === undefined);
const edge = file.personas.filter((persona) => persona.refused !== undefined);
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const named = (code: string): Persona | undefined =>
  file.personas.find((persona) => persona.code === code);

describe('packages/test-fixtures/personas.json (02 §14.3, §12.1)', () => {
  it('holds the 40 members: 24 students, 10 teachers and 6 PSG staff', () => {
    expect(members).toHaveLength(40);
    const count = (group: string): number => members.filter((p) => p.group === group).length;
    expect([count('student'), count('teacher'), count('psg')]).toEqual([24, 10, 6]);
  });

  it('names the 14 personas of 02 §12.1 with their codes and groups', () => {
    const expected: [string, string, string][] = [
      ['U-DRV', 'Karim Haddad', 'student'],
      ['U-ACC', 'Maya Khoury', 'student'],
      ['U-REQ', 'Jad Tannous', 'student'],
      ['U-INV', 'Rana Nassar', 'student'],
      ['U-PIN', 'Nour Salameh', 'psg'],
      ['U-UNR', 'Elie Karam', 'student'],
      ['U-BLK', 'Ziad Hayek', 'student'],
      ['U-SUS', 'Tarek Daher', 'student'],
      ['U-PAST', 'Léa Azar', 'student'],
      ['U-CXL', 'Hadi Maalouf', 'teacher'],
      ['U-NEW', 'Yara Rizk', 'student'],
      ['U-BAN', 'Omar Zein', 'psg'],
      ['MOD', 'Lina Fares', 'teacher'],
      ['ADM', 'Joseph Chahine', 'psg'],
    ];
    for (const [code, name, group] of expected) {
      const persona = named(code);
      expect(persona && `${persona.first} ${persona.last}`, code).toBe(name);
      expect(persona?.group, code).toBe(group);
    }
    expect(file.personas.filter((p) => p.code !== undefined)).toHaveLength(14);
  });

  it('plants exactly the four edge personas that the hooks must refuse (01 §8.2)', () => {
    expect(edge.map((p) => [p.username, p.refused])).toEqual([
      ['guest.acct1', 'B5'],
      ['foreign.tenant', 'B3'],
      ['lookalike', 'B6'],
      ['no.oid', 'B4'],
    ]);
  });

  it('plants exactly one bad value in each edge persona, the one its hook rule refuses (08 §5.5)', () => {
    const local = (email: string): boolean => /@(?:net\.)?demo\.usj\.test$/.test(email);
    for (const p of edge) {
      const bad = [
        ...(p.tid === FAKE_TENANT ? [] : ['B3']),
        ...(p.oid === null ? ['B4'] : []),
        ...(p.acct === 0 ? [] : ['B5']),
        ...(local(p.email) ? [] : ['B6']),
        ...(p.xms_edov ? [] : ['B7']),
      ];
      expect(bad, p.username).toEqual([p.refused]);
    }
    expect(edge.find((p) => p.refused === 'B3')?.tid).toBe('22222222-2222-4222-8222-222222222222');
    expect(edge.find((p) => p.refused === 'B5')?.acct).toBe(1);
    expect(edge.find((p) => p.refused === 'B6')?.email).toBe('lookalike@usj.edu');
  });

  it('gives every member a first.last username and the e-mail domain of their group (02 §14.2)', () => {
    const ascii = (text: string): string =>
      text
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z]/g, '');
    for (const p of members) {
      expect(p.username, p.username).toBe(`${ascii(p.first)}.${ascii(p.last)}`);
      const domain = p.group === 'student' ? 'net.demo.usj.test' : 'demo.usj.test';
      expect(p.email, p.username).toBe(`${p.username}@${domain}`);
    }
  });

  it('keeps usernames, e-mails, subjects and object ids unique, and the ids fixed UUID v4s', () => {
    const all = file.personas;
    for (const key of ['username', 'email', 'sub'] as const) {
      expect(new Set(all.map((p) => p[key])).size, key).toBe(all.length);
    }
    const oids = all.flatMap((p) => (p.oid === null ? [] : [p.oid]));
    expect(new Set(oids).size).toBe(oids.length);
    for (const id of [...all.map((p) => p.sub), ...oids]) expect(id).toMatch(UUID_V4);
    const subs = new Set(all.map((p) => p.sub));
    expect(oids.filter((oid) => subs.has(oid))).toEqual([]);
  });

  it('gives every member the fake USJ tenant, acct 0 and xms_edov true (01 §8.1)', () => {
    expect(file.tenant).toBe(FAKE_TENANT);
    for (const p of members) {
      expect([p.tid, p.acct, p.xms_edov, p.oid === null], p.username).toEqual([
        FAKE_TENANT,
        0,
        true,
        false,
      ]);
    }
  });

  it('draws names from the research-05 lists and resembles no public family', () => {
    // Research 05 §8.1's curated lists, plus Joseph and Lina, the two named staff of 02 §14.3.
    const firsts = new Set(
      'Elie Georges Charbel Jad Karim Rami Tarek Hadi Ali Omar Marc Anthony Ralph Fadi Ziad Joseph Maya Rita Nour Yara Léa Christelle Joëlle Rana Zeina Lara Nadine Sarah Fatima Hiba Aya Carla Mira Lina'.split(
        ' ',
      ),
    );
    const lasts = new Set(
      'Haddad Khoury Nassar Karam Salameh Daher Hayek Maalouf Rizk Tannous Chahine Azar Fares Hamdan Moussa Mansour Kassab Zein Awad Najjar Saliba'.split(
        ' ',
      ),
    );
    // Surnames of prominent political or public families (research 05 §8.1's denylist).
    const denylist = new Set(
      'Gemayel Hariri Frangieh Jumblatt Berri Aoun Geagea Mikati Salam Karami Chamoun Arslan Murr Sfeir Bassil Nasrallah Siniora Lahoud Sleiman Hrawi Solh Eddé Moawad Fattoush Skaff Tueni'.split(
        ' ',
      ),
    );
    for (const p of members) {
      expect(firsts.has(p.first), p.first).toBe(true);
      expect(lasts.has(p.last), p.last).toBe(true);
      expect(denylist.has(p.last), p.last).toBe(false);
    }
    expect(new Set(members.map((p) => `${p.first} ${p.last}`)).size).toBe(members.length);
  });
});

describe('packages/test-fixtures/claims.schema.json (08 §5.2: the Entra-shaped claims)', () => {
  const ajv = new Ajv({ allErrors: true });
  const validate = ajv.compile(JSON.parse(read(CLAIMS_SCHEMA_PATH)) as object);
  const failedPaths = (claims: Record<string, unknown>): string[] => {
    validate(claims);
    return [
      ...new Set(
        (validate.errors ?? []).map((error) =>
          error.keyword === 'required'
            ? `/${(error.params as { missingProperty: string }).missingProperty}`
            : error.instancePath,
        ),
      ),
    ];
  };

  // The schema is the shape both providers give (types and presence); the values the hooks refuse
  // (another tenant, a guest, another domain) are well-shaped, so only no.oid fails it.
  it('accepts the userinfo claims of every persona but no.oid, which fails on its missing oid', () => {
    for (const p of file.personas) {
      expect(failedPaths(claimsOf(p)), p.username).toEqual(p.oid === null ? ['/oid'] : []);
    }
  });

  it('allows the other claims Entra sends, and refuses a role outside student, teacher and PSG', () => {
    const karim = named('U-DRV');
    if (karim === undefined) throw new Error('U-DRV missing');
    expect(failedPaths({ ...claimsOf(karim), upn: 'karim', aio: 'x' })).toEqual([]);
    expect(failedPaths({ ...claimsOf(karim), roles: ['Student'] })).toEqual([]);
    expect(failedPaths({ ...claimsOf(karim), roles: ['admin'] })).toEqual(['/roles/0']);
    expect(failedPaths({ ...claimsOf(karim), acct: '0' })).toEqual(['/acct']);
  });
});

describe('infra/keycloak/realm-usj-dev.json (01 §8.2; 08 §5.1 hardening)', () => {
  const realm = buildRealm(file);
  const client = realm.clients.find((c) => c.clientId === 'cousj-supabase');

  it('is the generator output (pnpm realm:gen)', () => {
    expect(read(REALM_PATH)).toBe(realmText(file));
  });

  it('turns off self-registration, password reset and username edits, and names itself a demo', () => {
    expect(realm).toMatchObject({
      realm: 'usj-dev',
      enabled: true,
      registrationAllowed: false,
      resetPasswordAllowed: false,
      editUsernameAllowed: false,
      rememberMe: false,
      bruteForceProtected: true,
    });
    expect(realm.displayName).toBe('CoUSJ demo sign-in · fictitious accounts only');
    // Changed with the student's approval (B07 review): Keycloak's built-in admin-cli client is
    // declared, disabled, so it cannot hand out persona tokens by password; it was "1 client".
    expect(realm.clients.map((c) => [c.clientId, c['enabled']])).toEqual([
      ['cousj-supabase', true],
      ['admin-cli', false],
    ]);
    expect(realm.clients[1]).toMatchObject({
      publicClient: true,
      standardFlowEnabled: false,
      directAccessGrantsEnabled: false,
    });
  });

  it('makes cousj-supabase a confidential, standard-flow client without PKCE (01 §8.2)', () => {
    expect(client).toMatchObject({
      publicClient: false,
      standardFlowEnabled: true,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: false,
      secret: '${KEYCLOAK_SECRET}',
      redirectUris: ['${GOTRUE_CALLBACK_URL}'],
      webOrigins: [],
      defaultClientScopes: ['basic', 'profile', 'email'],
      optionalClientScopes: [],
    });
    // The console's login page, and (B08b, the student's rule of Sat 28 Nov 2026) the app's way back from
    // Keycloak's logout page in the two schemes that sign in on the test server (01 §7.3: development and
    // e2e use cousj-dev, staging cousj-staging); never production's cousj, which signs in with Entra.
    expect(client?.attributes).toEqual({
      'post.logout.redirect.uris':
        '${CONSOLE_LOGIN_URL}##cousj-dev://auth/signed-out##cousj-staging://auth/signed-out',
    });
  });

  it('always asks for the name and password on cousj-supabase: a browser-flow override with no cookie step (Q85 A)', () => {
    interface Flow {
      id: string;
      alias: string;
      providerId: string;
      topLevel: boolean;
      builtIn: boolean;
      authenticationExecutions: { authenticator: string; requirement: string }[];
    }
    const flows = realm['authenticationFlows'] as Flow[];
    const overrides = client?.['authenticationFlowBindingOverrides'] as Record<string, string>;
    expect(Object.keys(overrides)).toEqual(['browser']);
    const ask = flows.find((flow) => flow.id === overrides['browser']);
    expect(ask).toMatchObject({ providerId: 'basic-flow', topLevel: true, builtIn: false });
    expect(ask?.authenticationExecutions.map((e) => [e.authenticator, e.requirement])).toEqual([
      ['auth-username-password-form', 'REQUIRED'],
    ]);
    // No flow reuses Keycloak's session cookie, so a kept browser session never signs anyone in silently.
    expect(JSON.stringify(flows)).not.toContain('auth-cookie');
    // A realm that brings flows gets no default ones from Keycloak: it binds its own browser flow and the
    // client-secret check GoTrue's token request needs.
    const clients = flows.find((flow) => flow.alias === realm['clientAuthenticationFlow']);
    expect(clients).toMatchObject({ providerId: 'client-flow', topLevel: true });
    expect(clients?.authenticationExecutions.map((e) => e.authenticator)).toEqual([
      'client-secret',
    ]);
    expect(realm['browserFlow']).toBe(ask?.alias);
    expect(realm['authenticatorConfig']).toEqual([]);
  });

  it('carries the five flat mappers, each added to userinfo and the ID token (01 §8.2 table)', () => {
    const rows = (client?.protocolMappers ?? []).map((m) => [
      m.name,
      m.protocolMapper,
      m.config['user.attribute'] ?? null,
      m.config['jsonType.label'],
      m.config['multivalued'],
      m.config['userinfo.token.claim'],
      m.config['id.token.claim'],
      m.config['access.token.claim'],
    ]);
    const attribute = 'oidc-usermodel-attribute-mapper';
    expect(rows).toEqual([
      ['tid', attribute, 'tid', 'String', 'false', 'true', 'true', 'false'],
      ['oid', attribute, 'oid', 'String', 'false', 'true', 'true', 'false'],
      ['acct', attribute, 'acct', 'int', 'false', 'true', 'true', 'false'],
      ['xms_edov', attribute, 'xms_edov', 'boolean', 'false', 'true', 'true', 'false'],
      [
        'roles',
        'oidc-usermodel-realm-role-mapper',
        null,
        'String',
        'true',
        'true',
        'true',
        'false',
      ],
    ]);
  });

  it('declares the four claim attributes in the user profile, editable by an admin only', () => {
    const profile = realm.components['org.keycloak.userprofile.UserProfileProvider']?.[0];
    const config = JSON.parse(profile?.config['kc.user.profile.config']?.[0] ?? '{}') as {
      attributes: { name: string; permissions: { view: string[]; edit: string[] } }[];
      unmanagedAttributePolicy?: string;
    };
    expect(config.unmanagedAttributePolicy).toBeUndefined();
    const names = config.attributes.map((a) => a.name);
    expect(names).toEqual([
      'username',
      'email',
      'firstName',
      'lastName',
      'tid',
      'oid',
      'acct',
      'xms_edov',
    ]);
    for (const a of config.attributes) expect(a.permissions.edit, a.name).toEqual(['admin']);
  });

  it('creates every persona with its planted attributes and one realm role', () => {
    expect(realm.roles.realm.map((r) => r.name)).toEqual(['student', 'teacher', 'psg']);
    expect(realm.users).toHaveLength(44);
    for (const p of file.personas) {
      const user = realm.users.find((u) => u.username === p.username);
      expect(user, p.username).toMatchObject({
        id: p.sub,
        email: p.email,
        emailVerified: true,
        enabled: true,
        firstName: p.first,
        lastName: p.last,
        realmRoles: [p.group],
      });
      const want: Record<string, string[]> = {
        tid: [p.tid],
        acct: [String(p.acct)],
        xms_edov: [String(p.xms_edov)],
      };
      if (p.oid !== null) want['oid'] = [p.oid];
      expect(user?.attributes, p.username).toEqual(want);
    }
  });
});

describe('infra/compose/docker-compose.dev.yml keycloak (01 §5.2.3, §8.2; 08 §5.1)', () => {
  const compose = read('infra/compose/docker-compose.dev.yml');
  const lock = parseLock(read('infra/compose/images.lock'));
  const pinned = lock.images.get('quay.io/keycloak/keycloak');

  it('runs the image images.lock pins, by digest', () => {
    expect(pinned?.tag).toBe('26.8.2');
    expect(compose).toContain(`image: quay.io/keycloak/keycloak:26.8.2@${pinned?.digest ?? ''}`);
  });

  it('imports the realm at start, on the single issuer host, with no bootstrap admin', () => {
    expect(compose).toContain("command: ['start-dev', '--import-realm']");
    expect(compose).toContain(
      '../keycloak/realm-usj-dev.json:/opt/keycloak/data/import/realm-usj-dev.json:ro',
    );
    expect(compose).toContain('KC_HOSTNAME: ${KC_HOSTNAME:-http://idp.127.0.0.1.sslip.io:8080}');
    expect(compose).not.toMatch(/KC_BOOTSTRAP_ADMIN|KEYCLOAK_ADMIN/);
  });

  // dev-file storage in the container's writable layer outlives a restart, and the import skips a realm
  // that exists, so a restart kept a stale realm (B07 review). In memory, every start re-imports.
  it('keeps the dev-file database in memory, so every start re-imports the realm (01 §8.2)', () => {
    expect(compose).toContain("tmpfs: ['/opt/keycloak/data/h2:uid=1000,gid=0,mode=0770']");
  });
});
