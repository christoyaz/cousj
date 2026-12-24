// The Maestro selector check (B21): a full phone run takes 80 minutes, so this reads every flow first and fails when
// an id or a fixed text it looks for is no longer in the app's source or strings. Maestro matches both as a
// case-insensitive regex over the whole value. Ids must match a string literal of apps/mobile/src, or a template
// literal of it. Texts must match a whole string of en.json; a text with wildcards needs each of its fixed pieces to
// be in some string (a spoken label joins several). What the app does not hold (seed data, Android's and Keycloak's
// own words) is on the reviewed ALLOW list, a piece at a time with its reason; an entry nothing needs fails.
// It proves a selector can exist, not that it is on screen at that step. `pnpm test` runs it.
// Usage: node tools/checks/maestro-selectors.ts
import ts from 'typescript';
import { parseAllDocuments } from 'yaml';
import { read, walk } from './lib/repo.ts';
import { ALLOW } from './maestro-selectors.allow.ts';

export interface Selector {
  kind: 'id' | 'text';
  value: string;
}
export interface Allow {
  value: string;
  why: string;
}
/** A string as its fixed parts; a template has a hole between two parts. */
type Parts = string[];
export interface Catalogue {
  ids: Parts[];
  texts: Parts[];
}
export interface Inputs {
  /** Maestro flows by path. */
  flows: Record<string, string>;
  catalogue: Catalogue;
  allow: Allow[];
}

const SELECTOR_KEYS = new Set([
  'tapOn',
  'longPressOn',
  'doubleTapOn',
  'assertVisible',
  'assertNotVisible',
  'copyTextFrom',
  'visible',
  'notVisible',
  'element',
  'below',
  'above',
  'leftOf',
  'rightOf',
  'childOf',
  'containsChild',
  'containsDescendants',
  'from',
]);

/** Every key and value of a flow, at any depth. */
function entries(flow: string): [string, unknown][] {
  const out: [string, unknown][] = [];
  const go = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(go);
    else if (node !== null && typeof node === 'object')
      for (const [key, value] of Object.entries(node)) {
        out.push([key, value]);
        go(value);
      }
  };
  for (const document of parseAllDocuments(flow)) go(document.toJS());
  return out;
}

/** A selector that is one variable: `${NAME}`, or with a default. */
const VARIABLE = /^\$\{(?:typeof (\w+) [^}]*|(\w+))\}$/;

/** What a flow types itself: a later selector may look for it. */
export function typed(flow: string): string[] {
  return entries(flow).flatMap(([key, value]) =>
    key === 'inputText' && typeof value === 'string' ? [value] : [],
  );
}

export function selectors(flow: string): Selector[] {
  const out: Selector[] = [];
  const take = (value: unknown) => {
    if (typeof value === 'string') out.push({ kind: 'text', value });
    else if (value !== null && typeof value === 'object') {
      const { id, text } = value as { id?: unknown; text?: unknown };
      if (typeof id === 'string') out.push({ kind: 'id', value: id });
      if (typeof text === 'string') out.push({ kind: 'text', value: text });
    }
  };
  for (const [key, value] of entries(flow))
    if (SELECTOR_KEYS.has(key)) for (const one of [value].flat()) take(one);
  return out;
}

const ID_NAME = /(testid|id|ids|prefix)$/i;

/** Whether a literal is written where an id is: an attribute, property or binding named like one. */
function namesAnId(node: ts.Node): boolean {
  for (let at = node.parent; !ts.isSourceFile(at); at = at.parent) {
    if (
      ts.isJsxAttribute(at) ||
      ts.isPropertyAssignment(at) ||
      ts.isVariableDeclaration(at) ||
      ts.isBindingElement(at) ||
      ts.isParameter(at)
    )
      return ID_NAME.test(at.name.getText());
    if (ts.isCallExpression(at) || ts.isBlock(at)) return false;
  }
  return false;
}

/** The literals of the sources (templates keep their holes) and the strings ({{name}} is a hole). */
export function catalogue(sources: string[], strings: Record<string, string>): Catalogue {
  const ids: Parts[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node)) {
      if (namesAnId(node)) ids.push([node.text]);
    } else if (ts.isTemplateExpression(node) && namesAnId(node))
      ids.push([node.head.text, ...node.templateSpans.map((span) => span.literal.text)]);
    ts.forEachChild(node, visit);
  };
  for (const source of sources)
    visit(ts.createSourceFile('x.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  // The console's strings are no phone's words. A count is a hole that only digits fill.
  const shown = Object.entries(strings).filter(([key]) => !key.startsWith('console.'));
  return {
    ids,
    texts: shown.map(([, value]) => value.replaceAll('{{count}}', COUNT).split(/\{\{[^}]*\}\}/)),
  };
}

/** Where a string holds `{{count}}`. */
const COUNT = '\u0001';

/** Each choice of a plain group `(a|b)`, so that no choice hides behind another. */
function expanded(pattern: string): string[] {
  const group = /(?<!\\)\((?!\?)((?:\\.|[^()\\|])*(?:\|(?:\\.|[^()\\|])*)+)\)(?![?*+{])/.exec(
    pattern,
  );
  if (group === null) return [pattern];
  const [whole = '', inner = ''] = group;
  const before = pattern.slice(0, group.index);
  const after = pattern.slice(group.index + whole.length);
  return inner.split('|').flatMap((choice) => expanded(before + choice + after));
}

/** A flow's own `${...}`: its default where it has one, else anything. */
const withDefaults = (value: string): string =>
  value
    .replace(/\$\{typeof \w+ !== .undefined. && \w+ \|\| (['"])(.*?)\1\}/g, '$2')
    .replace(/\$\{[^}]*\}/g, '.*');

/** The alternatives of a regex at its top level. */
function alternatives(pattern: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === '\\') i += 1;
    else if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if (char === '|' && depth === 0) {
      out.push(pattern.slice(from, i));
      from = i + 1;
    }
  }
  return [...out, pattern.slice(from)];
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const whole = (pattern: string): RegExp | undefined => {
  try {
    return new RegExp(`^(?:${pattern})$`, 'i');
  } catch {
    return undefined;
  }
};
/** The literal a pattern stands for, when it has no regex construct. */
const literal = (pattern: string): string | undefined =>
  /(?<!\\)(?:\\\\)*[.*+?^$()|[\]{}]|\\[a-z]/i.test(pattern)
    ? undefined
    : pattern.replace(/\\(.)/g, '$1');

/** Whether an exact id is a literal, or fills a template; a leading hole must itself be an id (`${testID}-x`). */
function isId(id: string, ids: Parts[], depth = 0): boolean {
  return ids.some((parts) => {
    if (parts.length === 1) return parts[0] === id;
    const [head = '', ...rest] = parts;
    if (parts.join('').replace(/[-._]/g, '') === '') return false;
    if (head !== '')
      return new RegExp(`^${escape(head)}.+?${rest.map(escape).join('.+?')}$`).test(id);
    const tail = new RegExp(`^${rest.map(escape).join('.+?')}$`);
    if (depth >= 4) return false;
    // A leading hole is another id (`${testID}-confirm`): try every place it can end.
    for (let end = 1; end < id.length; end += 1)
      if (tail.test(id.slice(end)) && isId(id.slice(0, end), ids, depth + 1)) return true;
    return false;
  });
}

/** An id's dots are part of its name, so only another construct makes it a regex. */
const exactId = (pattern: string): string | undefined =>
  literal(pattern.replace(/(?<!\\)\.(?![*+?])/g, '\\.'));

function idFound(pattern: string, ids: Parts[]): boolean {
  const exact = exactId(pattern);
  if (exact !== undefined) return isId(exact, ids);
  const regex = whole(pattern);
  // A regex id: a literal it matches, or a template it matches with each hole filled with `x`.
  return (
    regex !== undefined &&
    ids.some(
      (parts) => (parts.length === 1 || (parts[0] ?? '').length > 2) && regex.test(parts.join('x')),
    )
  );
}

/** The fixed pieces of a regex: what is left between its wildcards, and between the commas of a spoken label. */
const pieces = (pattern: string): string[] =>
  pattern
    .replace(/\(\?[a-z]+\)/g, '')
    .split(/\\d(?:\{\d+\}|[+*?])?|\[[^\]]*\](?:[+*?])?|\.[*+?]?|[()|^$*+?]|\\b|, |: /)
    .flatMap((piece) => piece.replace(/\\(.)/g, '$1').split(/(?<=[.])\s+|\d[\d:]*/))
    .map((piece) => piece.trim())
    .filter((piece) => /[\p{L}]{2}/u.test(piece));

function textFound(pattern: string, texts: Parts[], allowed: (piece: string) => boolean): boolean {
  const regex = whole(pattern);
  const exact = literal(pattern);
  const matched = texts.some((parts) => {
    if (parts.length === 1 && !(parts[0] ?? '').includes(COUNT))
      return regex?.test(parts[0] ?? '') ?? false;
    if (exact === undefined) return false;
    // A template of mostly holes (`{{line}}.`, `From {{campus}}`) would accept any sentence: it needs two fixed
    // words, or one beside a count.
    const fixedText = parts.join(' ').replaceAll(COUNT, ' ');
    const words = fixedText.match(/\p{L}{2,}/gu) ?? [];
    const counts = parts.some((part) => part.includes(COUNT));
    if (words.length < (counts ? 1 : 2)) return false;
    const source = parts.map((part) => part.split(COUNT).map(escape).join('\\d+')).join('.+');
    return new RegExp(`^${source}$`, 'i').test(exact);
  });
  if (matched) return true;
  // Split the escaped dots apart from the wildcard dots before cutting.
  const found = pieces(pattern.replace(/\\\./g, '\u0000')).map((piece) =>
    piece.replaceAll('\u0000', '.').trim(),
  );
  if (found.length === 0) return exact === undefined && regex !== undefined;
  const fixed = texts.map((parts) => parts.join(' ').replaceAll(COUNT, ' ').trim().toLowerCase());
  // Unless the pattern opens with a wildcard, its first piece opens a string or a part of a spoken label.
  const anchored = !/^(\(\?[a-z]+\))?(\.|\\d|\[)/.test(pattern);
  const open = exact === undefined;
  return found
    .map((piece, index) => {
      const want = piece.toLowerCase();
      return (
        allowed(piece) ||
        (open &&
          fixed.some((text) =>
            anchored && index === 0 ? text.startsWith(want) : text.includes(want),
          ))
      );
    })
    .every(Boolean);
}

export function problems({ flows, catalogue: held, allow }: Inputs): string[] {
  const used = new Set<Allow>();
  const typedWords = new Set(Object.values(flows).flatMap(typed));
  const allowed = (piece: string): boolean => {
    if ([...typedWords].some((text) => text === piece || text.split(/, |: /).includes(piece)))
      return true;
    const entries = allow.filter((e) => e.value.toLowerCase() === piece.toLowerCase());
    for (const entry of entries) used.add(entry);
    return entries.length > 0;
  };
  const out: string[] = [];
  // A selector that is only a variable takes what another flow hands over under that name.
  const all = Object.values(flows).flatMap(selectors);
  const handed = Object.entries(flows).flatMap(([path, flow]) =>
    entries(flow)
      .filter(([key]) => key === 'env')
      .flatMap(([, env]) => Object.entries(env as Record<string, unknown>))
      .flatMap(([name, value]) =>
        typeof value !== 'string' || value.includes('${')
          ? []
          : all
              .filter((s) => VARIABLE.exec(s.value)?.slice(1).includes(name))
              .map(({ kind }) => ({ path, kind, value })),
      ),
  );
  for (const [path, flow] of Object.entries(flows)) {
    const own = handed.filter((s) => s.path === path);
    for (const { kind, value } of [...selectors(flow), ...own]) {
      const written = withDefaults(value);
      const choices = allowed(literal(written) ?? written)
        ? []
        : alternatives(written).flatMap(expanded);
      const found = choices.map((pattern) =>
        kind === 'id'
          ? idFound(pattern, held.ids) || allowed(exactId(pattern) ?? pattern)
          : allowed(literal(pattern) ?? pattern) || textFound(pattern, held.texts, allowed),
      );
      if (!found.every(Boolean)) out.push(`${path}: no ${kind} "${value}" in the app`);
    }
  }
  for (const entry of allow) {
    if (entry.why.trim() === '') out.push(`allow list: "${entry.value}" has no reason`);
    else if (!used.has(entry)) out.push(`allow list: nothing needs "${entry.value}"`);
  }
  return [...new Set(out)];
}

export function repoInputs(): Inputs {
  const files = (root: string, end: RegExp) =>
    walk(root).filter((path) => end.test(path) && !/__tests__|\.test\.|\/test\//.test(path));
  return {
    flows: Object.fromEntries(files('e2e/maestro', /\.yaml$/).map((path) => [path, read(path)])),
    catalogue: catalogue(
      ['apps/mobile/src', 'packages/schemas', 'packages/api-client/src']
        .flatMap((root) => files(root, /\.tsx?$/))
        .filter((path) => !path.includes('node_modules'))
        .map(read),
      JSON.parse(read('packages/i18n/en.json')) as Record<string, string>,
    ),
    allow: ALLOW,
  };
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const found = problems(repoInputs());
  for (const problem of found) console.error(`maestro-selectors: ${problem}`);
  if (found.length > 0) process.exitCode = 1;
  else console.log('maestro-selectors: OK');
}
