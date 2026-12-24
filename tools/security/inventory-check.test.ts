// B11c: the inventory check, T-INV-01 (design 02 §11, DM-14; 08 P1.5, BR-04.1; 09 §2.3, §4). It fails when a
// column of a table in a schema we own has no docs/data-inventory.yaml entry, when an entry names a column the
// database does not have, when a P, L, S or F column has no retention job, when a column granted to
// `authenticated` is marked visible to the system only, and when an entry is malformed or listed twice.
import { describe, expect, it } from 'vitest';
import { read } from '../checks/lib/repo.ts';
import { parse } from 'yaml';
import {
  INVENTORY_CATALOG_SQL,
  inventoryFindings,
  type InventoryCatalog,
} from './inventory-check.ts';

const entry = (column: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  table: 'public.profiles',
  column,
  purpose: 'a fictitious purpose',
  sensitivity: 'R',
  source: 'system',
  visible_to: ['self'],
  legal_basis: 'membership',
  retention: 'account lifetime',
  retention_job: 'none',
  on_account_deletion: 'delete',
  tag: 'P1',
  ...extra,
});

const doc = { version: 1, entries: [entry('id'), entry('first_name')] };
const catalog: InventoryCatalog = {
  columns: [
    { column: 'public.profiles.id', granted: true },
    { column: 'public.profiles.first_name', granted: true },
  ],
};

describe('inventoryFindings (T-INV-01)', () => {
  it('passes when the database and the inventory agree', () => {
    expect(inventoryFindings(catalog, doc)).toEqual([]);
  });

  it('fails on a planted column the inventory is missing', () => {
    const planted = {
      columns: [...catalog.columns, { column: 'public.profiles.planted', granted: false }],
    };
    expect(inventoryFindings(planted, doc)).toEqual([
      'column public.profiles.planted is in the database but not in docs/data-inventory.yaml',
    ]);
  });

  it('fails on a planted extra entry the database does not have', () => {
    const extra = { ...doc, entries: [...doc.entries, entry('gone')] };
    expect(inventoryFindings(catalog, extra)).toEqual([
      'entry public.profiles.gone is in docs/data-inventory.yaml but not in the database',
    ]);
  });

  it('fails on an entry listed twice', () => {
    const twice = { ...doc, entries: [...doc.entries, entry('id')] };
    expect(inventoryFindings(catalog, twice)).toEqual([
      'entry public.profiles.id is listed twice in docs/data-inventory.yaml',
    ]);
  });

  it.each(['P', 'L', 'S', 'F'])('needs a retention job on a %s column (02 §11)', (level) => {
    const personal = {
      ...doc,
      entries: [entry('id', { sensitivity: level }), entry('first_name')],
    };
    expect(inventoryFindings(catalog, personal)).toEqual([
      `entry public.profiles.id: sensitivity ${level} needs a retention_job (02 §11)`,
    ]);
    const withJob = {
      ...doc,
      entries: [
        entry('id', { sensitivity: level, retention_job: 'svc.delete_account' }),
        entry('first_name'),
      ],
    };
    expect(inventoryFindings(catalog, withJob)).toEqual([]);
  });

  it.each(['R', 'M', 'X'])('accepts no retention job on a %s column', (level) => {
    const plain = { ...doc, entries: [entry('id', { sensitivity: level }), entry('first_name')] };
    expect(inventoryFindings(catalog, plain)).toEqual([]);
  });

  it('fails on a column granted to authenticated but marked visible_to [system]', () => {
    const hidden = {
      ...doc,
      entries: [entry('id', { visible_to: ['system'] }), entry('first_name')],
    };
    expect(inventoryFindings(catalog, hidden)).toEqual([
      'entry public.profiles.id: authenticated may select it, but visible_to is [system] (02 §11)',
    ]);
    const notGranted = {
      columns: [
        { column: 'public.profiles.id', granted: false },
        { column: 'public.profiles.first_name', granted: true },
      ],
    };
    expect(inventoryFindings(notGranted, hidden)).toEqual([]);
    const more = {
      ...doc,
      entries: [entry('id', { visible_to: ['system', 'admins'] }), entry('first_name')],
    };
    expect(inventoryFindings(catalog, more)).toEqual([]);
  });

  it('refuses a malformed file or entry, field by field', () => {
    expect(inventoryFindings(catalog, null)).toEqual([
      'docs/data-inventory.yaml: version must be 1',
      'docs/data-inventory.yaml: entries must be a list',
    ]);
    const broken = {
      version: 1,
      entries: [
        entry('id', {
          table: 'profiles',
          purpose: ' ',
          sensitivity: 'Q',
          source: 'guess',
          visible_to: [],
          legal_basis: 'interest',
          retention: 3,
          retention_job: undefined,
          on_account_deletion: '',
          tag: null,
        }),
        'not an entry',
        entry('first_name'),
      ],
    };
    expect(inventoryFindings(catalog, broken)).toEqual([
      'entry 1 (profiles.id): table must be schema.table',
      'entry 1 (profiles.id): purpose must be a non-empty string',
      'entry 1 (profiles.id): retention must be a non-empty string',
      'entry 1 (profiles.id): retention_job must be a non-empty string',
      'entry 1 (profiles.id): on_account_deletion must be a non-empty string',
      'entry 1 (profiles.id): tag must be a non-empty string',
      'entry 1 (profiles.id): sensitivity must be one of R, M, P, L, S, F, X',
      'entry 1 (profiles.id): source must be one of member, idp, system, derived, admin',
      'entry 1 (profiles.id): legal_basis must be one of membership, consent, legal',
      'entry 1 (profiles.id): visible_to must be a non-empty list of strings',
      'entry 2: must be a mapping',
      'column public.profiles.id is in the database but not in docs/data-inventory.yaml',
    ]);
  });

  // The retro review of #92 (B01b, Mon 16 Nov 2026): String(['R']) is 'R', so a one-element list (or a
  // nested one) passed the enum check as if it were the single value.
  it.each([
    ['sensitivity', ['R'], 'R, M, P, L, S, F, X'],
    ['sensitivity', [['R']], 'R, M, P, L, S, F, X'],
    ['source', ['member'], 'member, idp, system, derived, admin'],
    ['legal_basis', ['consent'], 'membership, consent, legal'],
  ])('refuses a list as %s (%j): a single value only', (field, value, values) => {
    const listed = { version: 1, entries: [entry('id', { [field]: value }), entry('first_name')] };
    expect(inventoryFindings(catalog, listed)).toEqual([
      `entry 1 (public.profiles.id): ${field} must be one of ${values}`,
    ]);
  });

  it('reads every column of every table in the schemas we own, without extension tables', () => {
    expect(INVENTORY_CATALOG_SQL).toContain("('public', 'private', 'svc', 'wallet')");
    expect(INVENTORY_CATALOG_SQL).toContain("c.relkind in ('r', 'p')");
    expect(INVENTORY_CATALOG_SQL).toContain('not a.attisdropped');
    expect(INVENTORY_CATALOG_SQL).toContain("d.deptype = 'e'");
    expect(INVENTORY_CATALOG_SQL).toContain(
      "pg_catalog.has_column_privilege('authenticated', c.oid, a.attnum, 'select')",
    );
  });

  it('parses the committed inventory without a shape finding', () => {
    const committed = parse(read('docs/data-inventory.yaml')) as {
      entries: { table: string; column: string }[];
    };
    const own = {
      columns: committed.entries.map((row) => ({
        column: `${row.table}.${row.column}`,
        granted: false,
      })),
    };
    expect(inventoryFindings(own, committed)).toEqual([]);
  });
});

describe('INVENTORY_CATALOG_SQL', () => {
  it("lists the sign-in service's log, which holds e-mails and client addresses (01 §14.1)", () => {
    expect(INVENTORY_CATALOG_SQL).toContain(
      "(n.nspname = 'auth' and c.relname = 'audit_log_entries')",
    );
  });
});
