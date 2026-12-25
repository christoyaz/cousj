// B10: the matrix generator (design 08 §7.2–§7.4, 02 §12, 09 §4.3). security/rls-matrix.yaml and
// rpc-matrix.yaml become pgTAP files under supabase/tests/rls/ and supabase/tests/rpc/; `--check` fails when
// the committed files are stale. Fictitious personas only (packages/test-fixtures/personas.json).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { coveredFunctions, rpcCoverageFindings } from '../checks/rpc-coverage.ts';
import {
  loadErrorCodes,
  loadMatrixPersonas,
  loadRls,
  loadRpc,
  parseErrorCodes,
  parsePersonasSql,
  personaOrder,
  validateRls,
  validateRpc,
  type RlsMatrix,
  type RpcMatrix,
} from './matrix.ts';
import { GENERATED_HEADER, generate, readGenerated, staleFindings } from './rls-gen.ts';

const personas = loadMatrixPersonas();
const uid = (code: string): string => {
  const found = personas.find((persona) => persona.code === code);
  if (found === undefined) throw new Error(`no persona ${code}`);
  return found.uid;
};
const CODES = personas.map((persona) => persona.code);

const rls: RlsMatrix = {
  version: 1,
  defaults: { deny_writes: true, anon: 'denied', svc: 'denied' },
  tables: {
    'public.profiles': {
      rls: 'required',
      rows: { own_row: 'id = :uid', another_member: 'id <> :uid' },
      select: { own_row: ['members'], another_member: [] },
      columns: { badge: { select: [] } },
    },
    'private.identity_links': {
      rls: 'required',
      policies: 'none',
      grants: 'none',
      rows: { any_row: 'true' },
      select: { any_row: [] },
    },
  },
};
const rpc: RpcMatrix = {
  version: 1,
  rpcs: {
    admin_grant_role: {
      call: "public.admin_grant_role(:U-UNR, 'moderator', 'matrix check of the grant')",
      allow: ['ADM'],
      deny: {
        anon: '42501',
        MOD: 'forbidden',
        ADM_stale_sso: 'reauth_required',
        ADM_aal1: 'mfa_required',
      },
      others: 'forbidden',
    },
  },
  private: {
    owner_only: ['private.has_role(uuid, staff_role)'],
    authenticated: ['private.rls_in_ride_context(uuid)'],
    supabase_auth_admin: ['private.hook_custom_access_token(jsonb)'],
  },
};
const files = generate(rls, rpc, personas);
const file = (path: string): string => {
  const text = files.get(path);
  if (text === undefined) throw new Error(`not generated: ${path}`);
  return text;
};
const lines = (path: string, needle: string): string[] =>
  file(path)
    .split('\n')
    .filter((line) => line.includes(needle));
const assertions = (text: string): number =>
  text.split('\n').filter((line) => /^select (?!plan\(|\* from finish\(\))/.test(line)).length;

describe('the persona order (08 §7.1, 02 §12.1)', () => {
  it('is anon, the 14 personas of personas.json, then svc', () => {
    expect(personaOrder(personas)).toEqual(['anon', ...CODES, 'svc']);
    expect(CODES).toEqual([
      'U-DRV',
      'U-ACC',
      'U-REQ',
      'U-INV',
      'U-PIN',
      'U-UNR',
      'U-BLK',
      'U-SUS',
      'U-PAST',
      'U-CXL',
      'U-NEW',
      'U-BAN',
      'MOD',
      'ADM',
    ]);
  });
});

describe('generate: the file layout', () => {
  it('writes one file per table, one per RPC, the private helpers and the structure file', () => {
    expect([...files.keys()].sort()).toEqual([
      'supabase/tests/rls/00-structure.test.sql',
      'supabase/tests/rls/private.identity_links.test.sql',
      'supabase/tests/rls/public.profiles.test.sql',
      'supabase/tests/rpc/admin_grant_role.test.sql',
      'supabase/tests/rpc/private-helpers.test.sql',
    ]);
  });

  it('gives every file the header, the fixtures, a plan that counts its assertions and a rollback', () => {
    for (const [path, text] of files) {
      expect(text.startsWith(GENERATED_HEADER), path).toBe(true);
      expect(text, path).toContain(
        '\nbegin;\n\\set cousj_fixtures true\n\\ir ../fixtures/personas.sql\n',
      );
      // The private helpers count their own list, so two branches that add helpers merge cleanly.
      expect(text, path).toContain(
        path.endsWith('/private-helpers.test.sql')
          ? '\nselect plan((select count(*)::int from expected_execute));\n'
          : `select plan(${String(assertions(text))});`,
      );
      expect(text.endsWith('select * from finish();\nrollback;\n'), path).toBe(true);
    }
  });
});

describe('generate: a table file (02 §12.2, §12.3)', () => {
  const path = 'supabase/tests/rls/public.profiles.test.sql';

  it('checks that RLS is on', () => {
    expect(lines(path, 'relrowsecurity')).toHaveLength(1);
  });

  it('lets every member read its own row, with the persona id inlined', () => {
    // Pass 2, F8: the guards now quote predicates with literal() too, so only the read checks are counted.
    const own = lines(path, 'tests.check_select(').filter((line) => line.includes("'id = "));
    expect(own).toHaveLength(14);
    expect(own[0]).toBe(
      `select tests.check_select('U-DRV', 'public.profiles', 'id = ''${uid('U-DRV')}''', true, 'U-DRV reads own_row of public.profiles');`,
    );
    expect(own.every((line) => line.includes(', true, '))).toBe(true);
  });

  it('denies another member’s row to every member', () => {
    const other = lines(path, 'tests.check_select(').filter((line) => line.includes("'id <> "));
    expect(other).toHaveLength(14);
    expect(other.every((line) => line.includes(', false, '))).toBe(true);
  });

  it('denies every row to anon and svc (the anon and svc defaults)', () => {
    expect(lines(path, "tests.check_select('anon', 'public.profiles', 'true', false")).toHaveLength(
      1,
    );
    expect(lines(path, "tests.check_select('svc', 'public.profiles', 'true', false")).toHaveLength(
      1,
    );
  });

  it('expects 42501 on a restricted column for every persona', () => {
    const column = lines(path, 'select badge from public.profiles');
    expect(column).toHaveLength(16);
    expect(column.every((line) => line.includes("'^42501:'"))).toBe(true);
  });

  it('expects 42501 on insert, update and delete for every persona (deny_writes)', () => {
    for (const verb of ['insert', 'update', 'delete']) {
      const writes = lines(path, `tests.write_sql('${verb}', 'public.profiles')`);
      expect(writes, verb).toHaveLength(16);
      expect(writes.every((line) => line.includes("'^42501:'"))).toBe(true);
    }
  });

  it('checks that no API role holds a write privilege, truncate and column grants included (deny_writes; review F1)', () => {
    expect(lines(path, 'tests.no_write_privilege(')).toEqual([
      "select ok(tests.no_write_privilege('public.profiles'), 'anon, authenticated and service_role hold no write privilege on public.profiles, truncate and column grants included (02 DM-1)');",
    ]);
  });

  it('checks that each selector matches a fixture row for at least one persona (review F3, decision 7)', () => {
    const guards = lines(path, 'tests.selector_has_rows(');
    expect(guards).toHaveLength(2);
    expect(guards[0]).toBe(
      // Pass 2, F8: each predicate goes through the same literal() quoting as check_select's, not a fixed $p$ tag.
      `select tests.selector_has_rows('public.profiles', array[${personas.map((persona) => `'id = ''${persona.uid}'''`).join(', ')}], 'own_row of public.profiles matches a fixture row for at least one persona (F3)');`,
    );
    expect(guards[1]).toContain("'another_member of public.profiles matches a fixture row");
    expect(
      lines('supabase/tests/rls/private.identity_links.test.sql', 'tests.selector_has_rows('),
    ).toEqual([
      "select tests.selector_has_rows('private.identity_links', array['true'], 'any_row of private.identity_links matches a fixture row for at least one persona (F3)');",
    ]);
  });

  it('checks the policies and the grants a row says are absent', () => {
    const links = 'supabase/tests/rls/private.identity_links.test.sql';
    expect(lines(links, 'pg_policies')).toHaveLength(1);
    expect(lines(links, 'tests.no_privilege(')).toHaveLength(1);
    expect(lines(links, "'true', false")).toHaveLength(16);
  });
});

describe('generate: an RPC file (08 §7.4; rpc-matrix.yaml)', () => {
  const path = 'supabase/tests/rpc/admin_grant_role.test.sql';
  const call = `$$select public.admin_grant_role('${uid('U-UNR')}'::uuid, 'moderator', 'matrix check of the grant')$$`;

  it('declares what it covers (tools/checks/rpc-coverage.ts)', () => {
    expect(file(path)).toContain('\n-- covers: public.admin_grant_role\n');
  });

  it('lets the allowed persona call it', () => {
    expect(lines(path, "'ok', 'ADM may call")).toEqual([
      `select is(tests.call_as('ADM', ${call}), 'ok', 'ADM may call admin_grant_role');`,
    ]);
  });

  it('expects the exact code from each denied persona, the stale step-up included', () => {
    expect(lines(path, "tests.call_as('MOD', ")).toEqual([
      `select matches(tests.call_as('MOD', ${call}), '^PT[0-9]{3}:forbidden$', 'MOD is refused admin_grant_role with forbidden');`,
    ]);
    expect(lines(path, "tests.call_as('anon', ")[0]).toContain("'^42501:'");
    // the allowed call, the stale step-up and the session before MFA
    expect(lines(path, "tests.call_as('ADM', $$")).toHaveLength(3);
    expect(lines(path, '$$, true), ')).toEqual([
      `select matches(tests.call_as('ADM', ${call}, true), '^PT[0-9]{3}:reauth_required$', 'ADM_stale_sso is refused admin_grant_role with reauth_required');`,
    ]);
  });

  it('expects the exact code from a staff persona before MFA (B19, 06 §4.5)', () => {
    expect(lines(path, ', false, true), ')).toEqual([
      `select matches(tests.call_as('ADM', ${call}, false, true), '^PT[0-9]{3}:mfa_required$', 'ADM_aal1 is refused admin_grant_role with mfa_required');`,
    ]);
  });

  it('refuses every persona the row does not list with the row’s exact others code (decision 5)', () => {
    expect(lines(path, "tests.call_as('U-DRV', ")).toEqual([
      `select matches(tests.call_as('U-DRV', ${call}), '^PT[0-9]{3}:forbidden$', 'U-DRV is refused admin_grant_role with forbidden (others)');`,
    ]);
    expect(lines(path, "tests.call_as('svc', ")).toEqual([
      `select matches(tests.call_as('svc', ${call}), '^PT[0-9]{3}:forbidden$', 'svc is refused admin_grant_role with forbidden (others)');`,
    ]);
    expect(file(path)).not.toContain('isnt(');
  });

  it('expects an SQLSTATE others code as a SQLSTATE (decision 5)', () => {
    const svcOnly: RpcMatrix = {
      version: 1,
      rpcs: {
        get_public_config: {
          call: 'public.get_public_config()',
          allow: ['anon', 'members'],
          others: '42501',
        },
      },
    };
    const text =
      generate(rls, svcOnly, personas).get('supabase/tests/rpc/get_public_config.test.sql') ?? '';
    expect(text).toContain(
      "select matches(tests.call_as('svc', $$select public.get_public_config()$$), '^42501:', 'svc is refused get_public_config with 42501 (others)');",
    );
    expect(text).not.toContain('isnt(');
  });

  it('checks who may execute each private helper', () => {
    const helpers = 'supabase/tests/rpc/private-helpers.test.sql';
    expect(lines(helpers, 'private.has_role(uuid, staff_role)')).toHaveLength(3);
    expect(lines(helpers, "('authenticated', 'private.rls_in_ride_context(uuid)'")).toEqual([
      "insert into expected_execute (role, fn, allowed) values ('authenticated', 'private.rls_in_ride_context(uuid)', true);",
    ]);
    expect(lines(helpers, "('supabase_auth_admin', ")).toHaveLength(1);
    expect(lines(helpers, 'private.hook_custom_access_token(jsonb)')).toHaveLength(4);
    // Every listed row is checked, against the database, and names what it expects.
    expect(files.get(helpers)).toContain(
      "\nselect ok(has_function_privilege(role, fn, 'execute') = allowed, role || case when allowed then ' may ' else ' may not ' end || 'execute ' || fn) from expected_execute order by n;\n",
    );
  });
});

describe('generate: the structure file (02 §12.3 T-RLS-1)', () => {
  it('checks RLS on every table of our schemas', () => {
    expect(lines('supabase/tests/rls/00-structure.test.sql', 'tests.rls_enabled(')).toEqual([
      "select tests.rls_enabled('public');",
      "select tests.rls_enabled('private');",
      "select tests.rls_enabled('svc');",
      "select tests.rls_enabled('wallet');", // 08 §7.4, §7.5 (review F4, decision 8): vacuous until X6
    ]);
  });
});

describe('validateRls and validateRpc', () => {
  it('accept the committed matrices', () => {
    expect(validateRls(loadRls(), CODES)).toEqual([]);
    expect(validateRpc(loadRpc(), CODES)).toEqual([]);
  });

  it('refuse an unknown persona, a selector with no row predicate and an RPC with no call', () => {
    const bad = structuredClone(rls);
    const profiles = bad.tables['public.profiles'];
    if (profiles?.select === undefined) throw new Error('fixture');
    profiles.select['own_row'] = ['U-XYZ'];
    profiles.select['nobody_row'] = [];
    expect(validateRls(bad, CODES)).toEqual([
      'rls-matrix.yaml public.profiles select.own_row: unknown persona U-XYZ',
      'rls-matrix.yaml public.profiles select.nobody_row: no predicate under rows',
    ]);
    const badRpc = structuredClone(rpc);
    const grant = badRpc.rpcs['admin_grant_role'];
    if (grant === undefined) throw new Error('fixture');
    grant.call = "public.admin_grant_role(:U-XYZ, 'moderator', 'x')";
    grant.deny = { 'U-FOO': 'forbidden' };
    expect(validateRpc(badRpc, CODES)).toEqual([
      'rpc-matrix.yaml admin_grant_role call: unknown persona U-XYZ',
      'rpc-matrix.yaml admin_grant_role deny: unknown persona U-FOO',
    ]);
    delete (badRpc.rpcs['admin_grant_role'] as { call?: string }).call;
    expect(validateRpc(badRpc, CODES)).toContain('rpc-matrix.yaml admin_grant_role: no call');
  });

  it('accept a staff persona before MFA and refuse _aal1 on any other persona (B19, 06 §4.5)', () => {
    const ok = structuredClone(rpc);
    const grant = ok.rpcs['admin_grant_role'];
    if (grant === undefined) throw new Error('fixture');
    grant.deny = { ...grant.deny, MOD_aal1: 'mfa_required' };
    expect(validateRpc(ok, CODES)).toEqual([]);
    grant.deny = {
      'U-DRV_aal1': 'mfa_required',
      anon_aal1: 'mfa_required',
      'U-FOO_aal1': 'mfa_required',
    };
    expect(validateRpc(ok, CODES)).toEqual([
      'rpc-matrix.yaml admin_grant_role deny: unknown persona U-DRV_aal1',
      'rpc-matrix.yaml admin_grant_role deny: unknown persona anon_aal1',
      'rpc-matrix.yaml admin_grant_role deny: unknown persona U-FOO_aal1',
    ]);
  });

  it('refuse an RPC row that names no others code, or an empty one (decision 5)', () => {
    const badRpc = structuredClone(rpc);
    const grant = badRpc.rpcs['admin_grant_role'];
    if (grant === undefined) throw new Error('fixture');
    delete (grant as { others?: string }).others;
    expect(validateRpc(badRpc, CODES)).toEqual([
      'rpc-matrix.yaml admin_grant_role: no others code (the code every persona the row does not list gets)',
    ]);
    grant.others = '';
    expect(validateRpc(badRpc, CODES)).toEqual([
      'rpc-matrix.yaml admin_grant_role: no others code (the code every persona the row does not list gets)',
    ]);
  });

  it('refuse anon or svc in a select list (their defaults decide) and a persona both allowed and denied', () => {
    const bad = structuredClone(rls);
    const profiles = bad.tables['public.profiles'];
    if (profiles?.select === undefined) throw new Error('fixture');
    profiles.select['own_row'] = ['anon'];
    expect(validateRls(bad, CODES)).toEqual([
      'rls-matrix.yaml public.profiles select.own_row: anon and svc follow defaults, never a select list',
    ]);
    const badRpc = structuredClone(rpc);
    const grant = badRpc.rpcs['admin_grant_role'];
    if (grant === undefined) throw new Error('fixture');
    grant.deny = { ADM: 'forbidden' };
    expect(validateRpc(badRpc, CODES)).toEqual([
      'rpc-matrix.yaml admin_grant_role: ADM is both allowed and denied',
    ]);
  });
});

describe('staleFindings (pnpm rls:gen --check)', () => {
  it('names a stale, a missing and an extra generated file', () => {
    const expected = new Map([
      ['a.test.sql', 'one'],
      ['b.test.sql', 'two'],
    ]);
    const onDisk = new Map([
      ['a.test.sql', 'changed'],
      ['c.test.sql', 'three'],
    ]);
    expect(staleFindings(expected, onDisk)).toEqual([
      'a.test.sql is stale: run pnpm rls:gen',
      'b.test.sql is missing: run pnpm rls:gen',
      'c.test.sql is no longer generated from the matrices: run pnpm rls:gen',
    ]);
    expect(staleFindings(expected, new Map(expected))).toEqual([]);
  });

  it('finds the committed files up to date with the committed matrices', () => {
    const committed = generate(loadRls(), loadRpc(), personas);
    expect(staleFindings(committed, readGenerated())).toEqual([]);
  });
});

describe('generate: the optional parts of a row', () => {
  it('leaves out what a row or the defaults do not ask for, and lets a granted column be read', () => {
    const lean: RlsMatrix = {
      version: 1,
      defaults: { deny_writes: false },
      tables: {
        'public.faculties': {
          rows: { every_row: 'true' },
          select: { every_row: ['members'] },
          columns: { name: { select: ['members'] } },
        },
      },
    };
    const out = generate(lean, { version: 1, rpcs: {} }, personas);
    const text = out.get('supabase/tests/rls/public.faculties.test.sql') ?? '';
    expect(text).not.toContain('relrowsecurity');
    expect(text).not.toContain("tests.check_select('anon'");
    expect(text).not.toContain('tests.write_sql(');
    expect(text).toContain(
      "select is(tests.call_as('U-DRV', $$select name from public.faculties where false$$), 'ok', 'U-DRV may select public.faculties.name');",
    );
    expect(text).toContain(
      "select matches(tests.call_as('anon', $$select name from public.faculties where false$$), '^42501:', 'anon may not select public.faculties.name');",
    );
    const emptyHelpers = out.get('supabase/tests/rpc/private-helpers.test.sql') ?? '';
    expect(emptyHelpers).toContain('select plan((select count(*)::int from expected_execute));');
    expect(emptyHelpers).not.toContain('insert into expected_execute');
  });
});

describe('generate: no write-privilege check without deny_writes (review F1)', () => {
  it('leaves the privilege check out when the defaults do not deny writes', () => {
    const lean: RlsMatrix = {
      version: 1,
      defaults: { deny_writes: false },
      tables: { 'public.faculties': { rows: { every_row: 'true' }, select: { every_row: [] } } },
    };
    const out = generate(lean, { version: 1, rpcs: {} }, personas);
    expect(out.get('supabase/tests/rls/public.faculties.test.sql')).not.toContain(
      'tests.no_write_privilege(',
    );
  });
});

describe('readGenerated', () => {
  it('reads only the files that carry the header, and none from a missing folder', () => {
    const root = mkdtempSync(join(tmpdir(), 'b10-gen-'));
    mkdirSync(join(root, 'supabase/tests/rls'), { recursive: true });
    writeFileSync(join(root, 'supabase/tests/rls/a.test.sql'), `${GENERATED_HEADER}select 1;\r\n`);
    writeFileSync(join(root, 'supabase/tests/rls/hand.test.sql'), 'select 1;\n');
    expect([...readGenerated(root)]).toEqual([
      ['supabase/tests/rls/a.test.sql', `${GENERATED_HEADER}select 1;\n`],
    ]);
    rmSync(root, { recursive: true, force: true });
  });
});

describe('validateRls and validateRpc: the shape of a row', () => {
  it('refuse a select that is not a list, an unknown column persona and an unknown allowed persona', () => {
    const bad = structuredClone(rls);
    const profiles = bad.tables['public.profiles'];
    if (profiles?.select === undefined) throw new Error('fixture');
    (profiles.select as Record<string, unknown>)['own_row'] = 'members';
    profiles.columns = { badge: { select: ['members', 'U-XYZ'] } };
    bad.tables['public.bare'] = {};
    expect(validateRls(bad, CODES)).toEqual([
      'rls-matrix.yaml public.profiles select.own_row: must be a list of personas',
      'rls-matrix.yaml public.profiles columns.badge: unknown persona U-XYZ',
    ]);
    const badRpc = structuredClone(rpc);
    const grant = badRpc.rpcs['admin_grant_role'];
    if (grant === undefined) throw new Error('fixture');
    grant.allow = ['members', 'svc', 'U-XYZ'];
    delete grant.deny;
    expect(validateRpc(badRpc, CODES)).toEqual([
      'rpc-matrix.yaml admin_grant_role allow: unknown persona U-XYZ',
    ]);
  });
});

describe('parsePersonasSql', () => {
  it('refuses a persona line without its 12 values', () => {
    expect(() => parsePersonasSql("  ('U-DRV', 'karim.haddad'),")).toThrow(
      "personas.sql: 12 values expected in: ('U-DRV', 'karim.haddad'),",
    );
  });
});

// Pass 2, /code-review high with a security lens (Thu 12 Nov 2026; evidence/steps/b10/record.md).
describe('pass 2: service_role holds no EXECUTE on a public RPC it is not allowed (F1)', () => {
  it('adds a catalog check over every argument list of the name, so a forbidden code cannot hide a grant', () => {
    expect(lines('supabase/tests/rpc/admin_grant_role.test.sql', "'service_role', p.oid")).toEqual([
      "select ok(not exists (select 1 from pg_catalog.pg_proc as p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_grant_role' and pg_catalog.has_function_privilege('service_role', p.oid, 'execute')), 'service_role holds no EXECUTE on public.admin_grant_role (03 §1.1: service_role executes svc.* only)');",
    ]);
  });

  it('leaves it out when the row allows svc, and for an svc function', () => {
    const svcRows: RpcMatrix = {
      version: 1,
      rpcs: {
        get_public_config: { call: 'public.get_public_config()', allow: ['svc'], others: '42501' },
        'svc.outbox_claim': { call: 'svc.outbox_claim(1)', allow: ['svc'], others: '42501' },
      },
    };
    for (const [path, text] of generate(rls, svcRows, personas)) {
      expect(text, path).not.toContain("'service_role', p.oid");
    }
  });
});

describe('pass 2: every allowed persona owns a fixture row, or the matrix says it owns none (F2)', () => {
  const path = 'supabase/tests/rls/public.profiles.test.sql';

  it('checks each allowed persona’s own predicate, not only the best persona’s', () => {
    const owns = lines(path, 'tests.persona_has_rows(');
    expect(owns).toHaveLength(14); // own_row: every member; another_member allows no one
    expect(owns[0]).toBe(
      `select tests.persona_has_rows('public.profiles', 'id = ''${uid('U-DRV')}''', true, 'U-DRV owns a fixture row of own_row of public.profiles, so its read is not "0 of 0" (pass 2)');`,
    );
  });

  it('proves that a persona the selector names under empty owns no row, instead of reading "0 of 0" silently', () => {
    const staffOnly = structuredClone(rls);
    const profiles = staffOnly.tables['public.profiles'];
    if (profiles === undefined) throw new Error('fixture');
    profiles.empty = { own_row: ['U-DRV'] };
    expect(validateRls(staffOnly, CODES)).toEqual([]);
    const text = generate(staffOnly, rpc, personas).get(path) ?? '';
    expect(text).toContain(
      `select tests.persona_has_rows('public.profiles', 'id = ''${uid('U-DRV')}''', false, 'U-DRV owns no fixture row of own_row of public.profiles, as the matrix states under empty (pass 2)');`,
    );
    expect(text.split('\n').filter((line) => line.includes('persona_has_rows(')).length).toBe(14);
  });

  it('refuses an empty entry for a persona the selector does not allow, or for no such selector', () => {
    const bad = structuredClone(rls);
    const profiles = bad.tables['public.profiles'];
    if (profiles === undefined) throw new Error('fixture');
    profiles.empty = { another_member: ['U-DRV'], nobody_row: ['ADM'] };
    expect(validateRls(bad, CODES)).toEqual([
      'rls-matrix.yaml public.profiles empty.another_member: U-DRV is not allowed under select.another_member',
      'rls-matrix.yaml public.profiles empty.nobody_row: no such selector',
    ]);
  });
});

describe('pass 2: an RPC key with its schema (F5)', () => {
  it('covers <schema>.<name> in a file named after it, which rpc-coverage accepts', () => {
    const svcRow: RpcMatrix = {
      version: 1,
      rpcs: {
        'svc.outbox_claim': { call: 'svc.outbox_claim(1)', allow: ['svc'], others: '42501' },
      },
    };
    const out = generate(rls, svcRow, personas);
    const text = out.get('supabase/tests/rpc/svc.outbox_claim.test.sql') ?? '';
    expect(text).toContain('\n-- covers: svc.outbox_claim\n');
    expect(text).not.toContain('public.svc.');
    const covered = coveredFunctions([{ path: 'svc.outbox_claim.test.sql', text }]);
    expect(rpcCoverageFindings(['svc.outbox_claim'], covered)).toEqual([]);
  });
});

describe('pass 2: the codes of an RPC row are design 03 §1.3 codes or SQLSTATEs (F7)', () => {
  it('reads the codes of design 03 §1.3', () => {
    const codes = loadErrorCodes();
    for (const code of [
      'forbidden',
      'reauth_required',
      'not_found',
      'invalid_state',
      'seat_unavailable',
    ]) {
      expect(codes, code).toContain(code);
    }
    expect(codes).not.toContain('Code');
    expect(
      parseErrorCodes(
        '# x\n### 1.3 Error model\n| Code | HTTP |\n|---|---|\n| `a_b`, `c` | 400 |\n### 1.4 Next\n| `d` | 1 |\n',
      ),
    ).toEqual(['a_b', 'c']);
  });

  it('refuses any other others or deny code, so none can break the SQL or widen the regex', () => {
    const bad = structuredClone(rpc);
    const grant = bad.rpcs['admin_grant_role'];
    if (grant === undefined) throw new Error('fixture');
    grant.others = "it's";
    grant.deny = { anon: '42501', MOD: 'forbidden|.*', ADM_stale_sso: 'reauth_required' };
    expect(validateRpc(bad, CODES)).toEqual([
      "rpc-matrix.yaml admin_grant_role others: it's is neither a design 03 §1.3 code nor an SQLSTATE",
      'rpc-matrix.yaml admin_grant_role deny.MOD: forbidden|.* is neither a design 03 §1.3 code nor an SQLSTATE',
    ]);
    grant.others = 'no_such_code';
    grant.deny = {};
    expect(validateRpc(bad, CODES)).toEqual([
      'rpc-matrix.yaml admin_grant_role others: no_such_code is neither a design 03 §1.3 code nor an SQLSTATE',
    ]);
  });

  it('refuses an RPC key that is not <function> or <schema>.<function>', () => {
    const bad: RpcMatrix = {
      version: 1,
      rpcs: { "x'y": { call: 'public.get_public_config()', allow: ['anon'], others: '42501' } },
    };
    expect(validateRpc(bad, CODES)).toEqual([
      "rpc-matrix.yaml x'y: the name must be <function> or <schema>.<function>",
    ]);
  });
});

describe('pass 2: predicates are quoted with literal() and hold one expression (F8)', () => {
  it('quotes a predicate that holds $p$ so the generated SQL stays valid', () => {
    const odd = structuredClone(rls);
    const links = odd.tables['private.identity_links'];
    if (links?.rows === undefined) throw new Error('fixture');
    links.rows['any_row'] = "email like '%$p$%'";
    const text =
      generate(odd, rpc, personas).get('supabase/tests/rls/private.identity_links.test.sql') ?? '';
    expect(text).toContain("array['email like ''%$p$%''']");
    expect(text).not.toContain('$p$email');
  });

  it('refuses a predicate that holds a semicolon', () => {
    const bad = structuredClone(rls);
    const links = bad.tables['private.identity_links'];
    if (links?.rows === undefined) throw new Error('fixture');
    links.rows['any_row'] = 'true; drop table public.profiles';
    expect(validateRls(bad, CODES)).toEqual([
      'rls-matrix.yaml private.identity_links rows.any_row: a predicate is one boolean expression, with no ";"',
    ]);
  });
});

describe('pass 2 cross-check: an empty list leaves at least one allowed persona with a row', () => {
  it('refuses an empty list that names every persona the selector allows', () => {
    const bad = structuredClone(rls);
    const profiles = bad.tables['public.profiles'];
    if (profiles?.select === undefined) throw new Error('fixture');
    profiles.select['own_row'] = ['U-DRV', 'MOD'];
    profiles.empty = { own_row: ['U-DRV', 'MOD'] };
    expect(validateRls(bad, CODES)).toEqual([
      'rls-matrix.yaml public.profiles empty.own_row: every persona select.own_row allows is under empty, so its allowed reads are all "0 of 0"; at least one must own a fixture row',
    ]);
    profiles.select['own_row'] = ['members'];
    profiles.empty = { own_row: [...CODES] };
    expect(validateRls(bad, CODES)).toEqual([
      'rls-matrix.yaml public.profiles empty.own_row: every persona select.own_row allows is under empty, so its allowed reads are all "0 of 0"; at least one must own a fixture row',
    ]);
  });

  it('accepts an empty list that leaves one allowed persona out, and a selector that allows no one', () => {
    const ok = structuredClone(rls);
    const profiles = ok.tables['public.profiles'];
    if (profiles?.select === undefined) throw new Error('fixture');
    profiles.select['own_row'] = ['U-DRV', 'MOD'];
    profiles.empty = { own_row: ['U-DRV'], another_member: [] };
    expect(validateRls(ok, CODES)).toEqual([]);
  });
});

describe('pass 2 cross-check: an RPC row calls its own function, once', () => {
  const withCall = (call: string): RpcMatrix => {
    const doc = structuredClone(rpc);
    const grant = doc.rpcs['admin_grant_role'];
    if (grant === undefined) throw new Error('fixture');
    grant.call = call;
    return doc;
  };
  const NOT_ITS_CALL =
    'rpc-matrix.yaml admin_grant_role call: must be one call of public.admin_grant_role(…), with nothing before or after it';
  const NO_SEPARATOR =
    'rpc-matrix.yaml admin_grant_role call: must hold no ";" and no "$$" (it is one call inside a dollar quote)';

  it('accepts the call by its qualified or its bare name', () => {
    expect(
      validateRpc(withCall("public.admin_grant_role(:U-UNR, 'moderator', 'x')"), CODES),
    ).toEqual([]);
    expect(validateRpc(withCall("admin_grant_role(:U-UNR, 'a (b)', ')')"), CODES)).toEqual([]);
  });

  it('refuses a call that skips the body, names another function or does not start with the name', () => {
    expect(
      validateRpc(withCall("public.admin_grant_role(:U-UNR, 'moderator', 'x') where false"), CODES),
    ).toEqual([NOT_ITS_CALL]);
    expect(validateRpc(withCall('public.other_fn()'), CODES)).toEqual([NOT_ITS_CALL]);
    expect(validateRpc(withCall('public.admin_grant_role_x(1)'), CODES)).toEqual([NOT_ITS_CALL]);
    expect(validateRpc(withCall("1, public.admin_grant_role(:U-UNR, 'm', 'x')"), CODES)).toEqual([
      NOT_ITS_CALL,
    ]);
    expect(validateRpc(withCall("public.admin_grant_role(:U-UNR, 'm', 'x'"), CODES)).toEqual([
      NOT_ITS_CALL,
    ]);
  });

  it('refuses a semicolon or a $$ in the call', () => {
    expect(
      validateRpc(withCall("public.admin_grant_role(:U-UNR, 'm', 'x'); select 1"), CODES),
    ).toEqual([NOT_ITS_CALL, NO_SEPARATOR]);
    expect(validateRpc(withCall("public.admin_grant_role(:U-UNR, 'm', $$x$$)"), CODES)).toEqual([
      NO_SEPARATOR,
    ]);
  });

  it('never writes a call that holds $$ into a dollar quote', () => {
    expect(() =>
      generate(rls, withCall("public.admin_grant_role(:U-UNR, 'm', $$x$$)"), personas),
    ).toThrow('rls-gen: the call of admin_grant_role holds "$$"');
  });
});
