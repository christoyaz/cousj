// FS card generator (design 09 §9.2, §9.3): one card per docs/features.yaml entry. The reference fields
// are generated; the sections written by hand in a feature's own PR live between hand markers and are
// kept when the card is regenerated.
import { parse } from 'yaml';
import { exists, read } from '../checks/lib/repo.ts';
import { INVENTORY_FILE } from '../security/inventory-check.ts';
import {
  loadRls,
  loadRpc,
  RLS_MATRIX,
  RPC_MATRIX,
  type RlsMatrix,
  type RpcMatrix,
} from '../security/matrix.ts';
import { cell } from './markdown.ts';
import { narrowed, reads } from './rls.ts';
import { refusals } from './rpc.ts';

export interface Feature {
  id: string;
  slug: string;
  title: string;
  group: string;
  actors: string[];
  steps: string[];
  screens: string[];
  console: string[];
  settings: string[];
  notifications: string[];
  flows: string[];
  rcm: string[];
  status: string;
  /** The schema.table names the feature reads or writes (B105). */
  tables: string[];
  /** The functions it calls, as security/rpc-matrix.yaml names them. */
  rpcs: string[];
}

/** What the generated sections are read from. */
export interface CardSources {
  rls: RlsMatrix;
  rpc: RpcMatrix;
  inventory: unknown;
}

// Written by hand: the flows, rules and errors (09 §9.2), and the preconditions and states, which no
// catalogue holds. The permissions and the data collected are generated from the matrices and the data
// inventory (09 §9.3).
export const HAND_SECTIONS = ['preconditions', 'flows', 'rules', 'states', 'errors'] as const;

type Section = (typeof HAND_SECTIONS)[number] | 'permissions' | 'data';

const SECTIONS: { id: Section; heading: string }[] = [
  { id: 'preconditions', heading: 'Preconditions' },
  { id: 'flows', heading: 'Main and alternative flows' },
  { id: 'rules', heading: 'Business rules (with their app_settings keys and defaults)' },
  { id: 'states', heading: 'States' },
  { id: 'permissions', heading: 'Permissions' },
  { id: 'data', heading: 'Data collected' },
  { id: 'errors', heading: 'Errors and rate limits' },
];

const STUB = "TODO(docs): written in the feature's own pull request (design 09 §3.6).";

const isHand = (section: Section): section is (typeof HAND_SECTIONS)[number] =>
  (HAND_SECTIONS as readonly string[]).includes(section);

export function cardPath(feature: Pick<Feature, 'id' | 'slug'>): string {
  return `docs/fs/${feature.id}-${feature.slug}.md`;
}

const list = (values: string[] | undefined): string =>
  values !== undefined && values.length > 0 ? values.join(', ') : '—';

/**
 * The hand part of an existing card, whatever its line endings and the blank lines around it. A card
 * whose markers are missing, repeated or out of order is refused: regenerating it would lose its text.
 */
function handPart(existing: string | undefined, section: string): string {
  if (existing === undefined) return STUB;
  const text = existing.replace(/\r\n/g, '\n');
  const open = `<!-- hand:${section} -->`;
  const close = `<!-- /hand:${section} -->`;
  const once = (marker: string): boolean => text.split(marker).length === 2;
  const start = text.indexOf(open);
  const end = text.indexOf(close);
  if (!once(open) || !once(close) || end < start) {
    throw new Error(
      `the ${open} … ${close} markers are missing, repeated or out of order; restore them so the hand-written text is kept`,
    );
  }
  const raw = text.slice(start + open.length, end);
  // Each marker present once can still cross another section's: no part may hold a marker.
  const nested = /<!-- \/?hand:[a-z]+ -->/.exec(raw);
  if (nested !== null) {
    throw new Error(
      `the ${open} part holds another marker, ${nested[0]}: the sections overlap; restore them so the hand-written text is kept`,
    );
  }
  // Only the blank lines around the part go: the indentation of its lines is Markdown (a code block).
  const part = raw.replace(/^(?:[ \t]*\n)+/, '').trimEnd();
  return part === '' ? STUB : part;
}

let repoSources: CardSources | undefined;
const loadSources = (): CardSources =>
  (repoSources ??= { rls: loadRls(), rpc: loadRpc(), inventory: parse(read(INVENTORY_FILE)) });

interface Column {
  table: string;
  column: string;
  sensitivity: string;
  retention: string;
}

const columnsOf = (inventory: unknown): Column[] => (inventory as { entries: Column[] }).entries;

/** A listed table must be in both the RLS matrix and the inventory, so that neither section is silently short. */
function tableSections(feature: Feature, sources: CardSources): [string[], string[]] {
  const access: string[] = [];
  const data: string[] = [];
  for (const name of feature.tables) {
    const columns = columnsOf(sources.inventory).filter((entry) => entry.table === name);
    const row = Object.hasOwn(sources.rls.tables, name) ? sources.rls.tables[name] : undefined;
    if (row === undefined || columns.length === 0)
      throw new Error(
        `docs/features.yaml ${feature.id}: unknown table ${name} (it must be in ${RLS_MATRIX} and ${INVENTORY_FILE})`,
      );
    access.push(`| \`${name}\` | ${reads(row) || '—'} | ${narrowed(row) || '—'} |`);
    const groups = new Map<string, string[]>();
    for (const { column, sensitivity, retention } of columns) {
      const key = `${cell(sensitivity)} | ${cell(retention)}`;
      groups.set(key, [...(groups.get(key) ?? []), `\`${column}\``]);
    }
    for (const [key, names] of groups) data.push(`| \`${name}\` | ${names.join(', ')} | ${key} |`);
  }
  return [access, data];
}

function rpcRows(feature: Feature, sources: CardSources): string[] {
  return feature.rpcs.map((name) => {
    const rpc = Object.hasOwn(sources.rpc.rpcs, name) ? sources.rpc.rpcs[name] : undefined;
    if (rpc === undefined)
      throw new Error(
        `docs/features.yaml ${feature.id}: unknown function ${name} (not in ${RPC_MATRIX})`,
      );
    const allow = rpc.allow.length === 0 ? 'none on the fixtures' : rpc.allow.join(', ');
    return `| \`${name}\` | ${cell(allow)} | ${cell(refusals(rpc.deny ?? {}))} | ${cell(`\`${rpc.others}\``)} |`;
  });
}

function generatedSections(
  feature: Feature,
  sources: CardSources,
): Record<'permissions' | 'data', string> {
  const [access, data] = tableSections(feature, sources);
  const calls = rpcRows(feature, sources);
  const permissions: string[] = [];
  if (access.length > 0)
    permissions.push(
      [
        `Tables, as \`${RLS_MATRIX}\` expects them ([permission matrix](../generated/rls-matrix.md)). No client`,
        'writes to any of them.',
        'Each cell holds with the test fixtures and the feature switches as shipped; turning a switch on can widen',
        'one (with `features.group_chat` on, a member also reads the messages of their group chats). The table',
        'shows direct reads only: the functions below run with their own rights and can return more, to members',
        'and to staff.',
        '',
        '| Table | Who reads which rows directly | Columns with their own rule |',
        '| --- | --- | --- |',
        ...access,
      ].join('\n'),
    );
  if (calls.length > 0)
    permissions.push(
      [
        `Functions, as the test call of \`${RPC_MATRIX}\` answers each persona ([RPC catalogue](../generated/rpc-catalogue.md)).`,
        'This is not an access list: "none on the fixtures" means the one test call succeeds for no persona there,',
        "for instance because the fixtures' state or the call's arguments stop it.",
        '',
        '| Function | Succeeds in the matrix call | Gets instead | Everyone else |',
        '| --- | --- | --- | --- |',
        ...calls,
      ].join('\n'),
    );
  return {
    permissions: permissions.join('\n\n') || 'This feature lists no table and no function.',
    data:
      data.length === 0
        ? 'This feature lists no table.'
        : [
            'The main tables of this feature, picked by hand: the list is not proven complete.',
            '',
            'Every column of the tables above, with its sensitivity class (design 02 §11) and retention. A table can',
            'serve other features too. Purpose, source and deletion are in the [data inventory](../generated/data-inventory.md).',
            '',
            '| Table | Columns | Class | Retention |',
            '| --- | --- | --- | --- |',
            ...data,
          ].join('\n'),
  };
}

export function renderCard(
  feature: Feature,
  existing?: string,
  sources: CardSources = loadSources(),
): string {
  const generated = generatedSections(feature, sources);
  const lines = [
    '<!-- GENERATED by tools/docs/features.ts from docs/features.yaml: edit only between the hand markers -->',
    '',
    `# ${feature.id} · ${feature.title}`,
    '',
    '| Field | Value |',
    '| --- | --- |',
    `| Group | ${feature.group} |`,
    `| Actors | ${list(feature.actors)} |`,
    `| Steps | ${list(feature.steps)} |`,
    `| Screens | ${list(feature.screens)} |`,
    `| Console pages | ${list(feature.console)} |`,
    `| Settings | ${list(feature.settings)} |`,
    `| Notifications | ${list(feature.notifications)} |`,
    `| Test flows | ${list(feature.flows)} |`,
    `| Brief and addendum rows | ${list(feature.rcm)} |`,
    `| Status | ${feature.status} |`,
  ];
  for (const { id, heading } of SECTIONS) {
    lines.push('', `## ${heading}`, '');
    if (isHand(id)) {
      lines.push(`<!-- hand:${id} -->`, '', handPart(existing, id), '', `<!-- /hand:${id} -->`);
    } else {
      lines.push(generated[id]);
    }
  }
  return lines.join('\n') + '\n';
}

export const readFeaturesDoc = (): unknown => parse(read('docs/features.yaml'));

export function loadFeatures(doc: unknown = readFeaturesDoc()): Feature[] {
  const features = (doc as { features?: unknown } | null)?.features;
  return Array.isArray(features) ? (features as Feature[]) : [];
}

/** Every card as the sources say it should read now, keyed by its path. */
export function generateCards(features: Feature[] = loadFeatures()): Map<string, string> {
  const cards = new Map<string, string>();
  for (const feature of features) {
    const path = cardPath(feature);
    try {
      cards.set(path, renderCard(feature, exists(path) ? read(path) : undefined));
    } catch (error) {
      throw new Error(`${path}: ${(error as Error).message}`, { cause: error });
    }
  }
  return cards;
}
