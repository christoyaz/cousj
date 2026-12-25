// The inventory check, T-INV-01 (design 02 §11, DM-14; 08 P1.5, BR-04.1; 09 §2.3, §4; B11c): every column of
// every table in a schema we own has one docs/data-inventory.yaml entry, and every entry names a column that
// exists. The one table of another owner it covers is GoTrue's auth.audit_log_entries (01 §14.1). It also applies 02 §11's two rules (a P, L, S or F column names its retention job; a column that
// `authenticated` may select is not marked visible to the system only) and checks each entry's shape. Runs on
// the local database after `supabase db reset`. The launcher is security/inventory-check.ts.
export const INVENTORY_FILE = 'docs/data-inventory.yaml';

export interface InventoryCatalog {
  /** Each column as `schema.table.column`, with whether `authenticated` may select it. */
  columns: { column: string; granted: boolean }[];
}

export const INVENTORY_CATALOG_SQL = `
select pg_catalog.json_build_object('columns', coalesce((
  select pg_catalog.json_agg(pg_catalog.json_build_object(
      'column', n.nspname || '.' || c.relname || '.' || a.attname,
      'granted', pg_catalog.has_column_privilege('authenticated', c.oid, a.attnum, 'select'))
    order by n.nspname, c.relname, a.attnum)
  from pg_catalog.pg_class as c
  join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
  join pg_catalog.pg_attribute as a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where (n.nspname in ('public', 'private', 'svc', 'wallet')
      or (n.nspname = 'auth' and c.relname = 'audit_log_entries'))
    and c.relkind in ('r', 'p')
    and not exists (select 1 from pg_catalog.pg_depend as d
      where d.classid = 'pg_catalog.pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')), '[]'))
`;

const TEXT_FIELDS = [
  'purpose',
  'retention',
  'retention_job',
  'on_account_deletion',
  'tag',
] as const;
const ENUMS: [field: string, values: string[]][] = [
  ['sensitivity', ['R', 'M', 'P', 'L', 'S', 'F', 'X']],
  ['source', ['member', 'idp', 'system', 'derived', 'admin']],
  ['legal_basis', ['membership', 'consent', 'legal']],
];
/** The sensitivity levels that need a retention job (02 §11). */
const NEEDS_JOB = new Set(['P', 'L', 'S', 'F']);

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

/** The findings of one entry's shape; `label` names it in each message. */
function shapeFindings(row: Record<string, unknown>, label: string): string[] {
  const findings: string[] = [];
  if (
    typeof row['table'] !== 'string' ||
    !/^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/.test(row['table'])
  )
    findings.push(`${label}: table must be schema.table`);
  if (!isText(row['column'])) findings.push(`${label}: column must be a non-empty string`);
  for (const field of TEXT_FIELDS)
    if (!isText(row[field])) findings.push(`${label}: ${field} must be a non-empty string`);
  // A string only: String(['R']) is 'R', so a one-element list passed (the retro review of #92, B01b).
  for (const [field, values] of ENUMS) {
    const value = row[field];
    if (typeof value !== 'string' || !values.includes(value))
      findings.push(`${label}: ${field} must be one of ${values.join(', ')}`);
  }
  const visible = row['visible_to'];
  if (!Array.isArray(visible) || visible.length === 0 || !visible.every(isText))
    findings.push(`${label}: visible_to must be a non-empty list of strings`);
  return findings;
}

export function inventoryFindings(catalog: InventoryCatalog, doc: unknown): string[] {
  const findings: string[] = [];
  const root = (doc ?? {}) as { version?: unknown; entries?: unknown };
  if (root.version !== 1) findings.push(`${INVENTORY_FILE}: version must be 1`);
  if (!Array.isArray(root.entries)) {
    findings.push(`${INVENTORY_FILE}: entries must be a list`);
    return findings;
  }
  const granted = new Map(catalog.columns.map((row) => [row.column, row.granted]));
  const listed = new Set<string>();
  (root.entries as unknown[]).forEach((raw, index) => {
    const number = String(index + 1);
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      findings.push(`entry ${number}: must be a mapping`);
      return;
    }
    const row = raw as Record<string, unknown>;
    const name = `${String(row['table'])}.${String(row['column'])}`;
    const shape = shapeFindings(row, `entry ${number} (${name})`);
    findings.push(...shape);
    if (shape.some((finding) => /: (table|column) must/.test(finding))) return;
    if (listed.has(name)) {
      findings.push(`entry ${name} is listed twice in ${INVENTORY_FILE}`);
      return;
    }
    listed.add(name);
    if (!granted.has(name))
      findings.push(`entry ${name} is in ${INVENTORY_FILE} but not in the database`);
    const job = row['retention_job'];
    if (NEEDS_JOB.has(String(row['sensitivity'])) && (!isText(job) || job.trim() === 'none'))
      findings.push(
        `entry ${name}: sensitivity ${String(row['sensitivity'])} needs a retention_job (02 §11)`,
      );
    const visible = row['visible_to'];
    if (
      granted.get(name) === true &&
      Array.isArray(visible) &&
      visible.length === 1 &&
      visible[0] === 'system'
    )
      findings.push(
        `entry ${name}: authenticated may select it, but visible_to is [system] (02 §11)`,
      );
  });
  for (const { column } of catalog.columns)
    if (!listed.has(column))
      findings.push(`column ${column} is in the database but not in ${INVENTORY_FILE}`);
  return findings;
}
