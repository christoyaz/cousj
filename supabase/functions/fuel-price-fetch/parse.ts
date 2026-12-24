// The reader of IPT's "Weekly Fuel Prices" page (design 04 §7.7.1 step 1; 08 PR-8 "strict parsing"; B69). It knows one
// shape: one heading "Weekly Fuel Prices DD / MM / YYYY", then, before any other heading, a table in which the rows
// UNL 95, UNL 98 and Diesel each stand once and hold one price ("2,845,000", with or without "L.L."), and which holds
// no other date. No other table of the page names a fuel. Anything else is null: a failed fetch the admins hear of,
// never a guessed price. Other rows (the gas cylinder) are passed over. A price is taken only from what a visitor
// sees, so hidden or struck-out markup on or around the heading and the table refuses the page, as does HTML a browser
// would read otherwise than this reader. Hiding by a style sheet or a script is not seen. The figures are not judged
// here: the hard checks are svc.ingest_fuel_price's. No HTML is kept or rendered; the page is read in one pass, so a
// hostile one costs no more than its size.

export interface FuelTable {
  /** The table's date, YYYY-MM-DD. */
  effectiveOn: string;
  /** LBP per 20 L. */
  ron95: number;
  ron98: number;
  diesel: number;
}

type Token =
  | { kind: 'text'; text: string }
  | { kind: 'open'; name: string; hidden: boolean }
  | { kind: 'close'; name: string };

const TAG = /<(\/?)([a-z][^\t\n\f\r />]*)/iy;
const BETWEEN = /[\t\n\f\r /]*/y;
const ATTRIBUTE = /[^\t\n\f\r />][^\t\n\f\r />=]*/y;
const EQUALS = /[\t\n\f\r ]*=[\t\n\f\r ]*/y;
const UNQUOTED = /[^\t\n\f\r >]*/y;
// Their content is text to a browser, or is not shown.
const RAW = new Set([
  'script',
  'style',
  'textarea',
  'title',
  'noscript',
  'template',
  'iframe',
  'noembed',
  'noframes',
  'xmp',
]);

/** A style that hides, or one written so that this cannot be told (an entity, an escape, a comment). */
const hides = (style: string): boolean =>
  /display:none|visibility:hidden|[&\\]|\/\*/.test(style.replace(/\s+/g, '').toLowerCase());

/** The sticky match at `from`, or ''. */
function matchAt(pattern: RegExp, html: string, from: number): string {
  pattern.lastIndex = from;
  return pattern.exec(html)?.[0] ?? '';
}

/**
 * The rest of a tag from `from`: where it ends (after its '>') and whether it hides its element. Null when it never
 * ends, or holds a quote where a browser would take it as part of a name or a value.
 */
function restOfTag(html: string, from: number): { end: number; hidden: boolean } | null {
  let at = from;
  let hidden = false;
  for (;;) {
    at += matchAt(BETWEEN, html, at).length;
    if (at >= html.length) return null;
    if (html[at] === '>') return { end: at + 1, hidden };
    const name = matchAt(ATTRIBUTE, html, at).toLowerCase();
    if (/["'<]/.test(name)) return null;
    at += name.length;
    let value = '';
    const equals = matchAt(EQUALS, html, at);
    if (equals !== '') {
      at += equals.length;
      const quote = html[at];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, at + 1);
        if (close === -1) return null;
        value = html.slice(at + 1, close);
        at = close + 1;
      } else {
        value = matchAt(UNQUOTED, html, at);
        if (/["']/.test(value)) return null;
        at += value.length;
      }
    }
    if (name === 'hidden' || name === 'aria-hidden' || (name === 'style' && hides(value))) {
      hidden = true;
    }
  }
}

/** The page as tags and texts, without comments, scripts and the like; null for HTML not surely read. */
function tokens(html: string): Token[] | null {
  const out: Token[] = [];
  let at = 0;
  while (at < html.length) {
    const next = html.indexOf('<', at);
    if (next !== at) {
      out.push({ kind: 'text', text: html.slice(at, next === -1 ? html.length : next) });
      if (next === -1) break;
    }
    if (html.startsWith('<!--', next)) {
      if (html.startsWith('<!-->', next) || html.startsWith('<!--->', next)) return null;
      const end = html.indexOf('-->', next + 4);
      // A browser ends a comment at "--!>" too.
      if (end === -1 || html.slice(next + 4, end).includes('--!>')) return null;
      at = end + 3;
      continue;
    }
    TAG.lastIndex = next;
    const tag = TAG.exec(html);
    if (tag === null) {
      if (!/[!?/]/.test(html[next + 1] ?? '')) {
        out.push({ kind: 'text', text: '<' });
        at = next + 1;
        continue;
      }
      // The doctype or a stray declaration, which a browser ends at the first '>'.
      at = html.indexOf('>', next + 1) + 1;
      if (at === 0) return null;
      continue;
    }
    const rest = restOfTag(html, TAG.lastIndex);
    if (rest === null) return null;
    at = rest.end;
    const name = (tag[2] ?? '').toLowerCase();
    const open = tag[1] === '';
    if (open && name === 'plaintext') return null;
    if (open && RAW.has(name)) {
      const close = new RegExp(`</${name}[\\s>/]`, 'gi');
      close.lastIndex = at;
      const end = close.exec(html);
      if (end === null) return null;
      // A template in a template ends later than its first end tag.
      if (name === 'template' && /<template[\s/>]/i.test(html.slice(at, end.index))) return null;
      const after = restOfTag(html, end.index + name.length + 2);
      if (after === null) return null;
      at = after.end;
      continue;
    }
    out.push(open ? { kind: 'open', name, hidden: rest.hidden } : { kind: 'close', name });
  }
  return out;
}

/** A text as a reader sees it: hard spaces are spaces, runs of them one. Other entities stay, and match nothing. */
const shown = (text: string): string =>
  text
    .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const HEADING = /^Weekly Fuel Prices ?([0-9]{2}) ?\/ ?([0-9]{2}) ?\/ ?(20[0-9]{2})$/;
const PRICE = /^(?:(?:L\.L\.|LBP) ?)?([0-9]{1,3}(?:,[0-9]{3}){1,3})(?: ?(?:L\.L\.|LBP))?$/;
const isHeading = (name: string): boolean => /^h[1-6]$/.test(name);

/** The heading's date when the calendar has it. */
function headingDate(text: string): string | null {
  const match = HEADING.exec(text);
  if (match === null) return null;
  const iso = `${match[3] ?? ''}-${match[2] ?? ''}-${match[1] ?? ''}`;
  const time = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(iso) ? iso : null;
}

interface Heading {
  text: string;
  /** The token that opens it, and the one after its end tag; `after` is null when it has none. */
  from: number;
  after: number | null;
}

/** Every heading that starts as the fuel heading and holds a figure, however it is worded after that. */
function fuelHeadings(list: Token[]): Heading[] {
  const found: Heading[] = [];
  let parts: string[] | null = null;
  let from = 0;
  const end = (after: number | null) => {
    const text = shown(parts?.join('') ?? '');
    if (/^weekly fuel prices.*[0-9]/i.test(text)) found.push({ text, from, after });
    parts = null;
  };
  for (const [index, token] of list.entries()) {
    if (token.kind === 'text') parts?.push(token.text);
    else if (isHeading(token.name)) {
      if (token.kind === 'close') end(index + 1);
      else {
        end(null);
        parts = [];
        from = index;
      }
    }
  }
  end(null);
  return found;
}

/** The first table from `from`: its rows, each the shown texts of its cells, and its end; null for a shape not known. */
function tableRows(list: Token[], from: number): { rows: string[][]; end: number } | null {
  const rows: string[][] = [];
  let inside = false;
  let cell: string[] | null = null;
  const endCell = () => {
    if (cell !== null) rows.at(-1)?.push(shown(cell.join('')));
    cell = null;
  };
  for (let index = from; index < list.length; index += 1) {
    const token = list[index];
    if (token === undefined) break;
    if (token.kind === 'text') {
      cell?.push(token.text);
      continue;
    }
    if (isHeading(token.name)) return null;
    if (token.name === 'table') {
      if (token.kind === 'close') {
        if (!inside) continue;
        endCell();
        return { rows, end: index };
      }
      if (inside) return null;
      inside = true;
    } else if (inside && token.name === 'tr') {
      endCell();
      if (token.kind === 'open') rows.push([]);
    } else if (inside && (token.name === 'td' || token.name === 'th')) {
      endCell();
      if (token.kind === 'open') cell = [];
    }
  }
  return null;
}

const FUEL = /UNL ?9[58]|Diesel/i;

/** The texts of every table that names a fuel; a table's own text, not that of the tables in it. */
function fuelTables(list: Token[]): string[][] {
  const open: string[][] = [];
  const found: string[][] = [];
  const end = (parts: string[] | undefined) => {
    if (parts !== undefined && FUEL.test(shown(parts.join('')))) found.push(parts);
  };
  for (const token of list) {
    if (token.kind === 'text') open.at(-1)?.push(token.text);
    else if (token.name === 'table') {
      if (token.kind === 'open') open.push([]);
      else end(open.pop());
    }
  }
  for (const parts of open) end(parts);
  return found;
}

const MONTH =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE = new RegExp(
  '[0-9]{1,4} ?[/.\\-–—] ?[0-9]{1,2} ?[/.\\-–—] ?[0-9]{1,4}' +
    `|\\b${MONTH}\\b\\.? ?[0-9]|[0-9](?:st|nd|rd|th)? ?(?:of )?${MONTH}\\b`,
  'i',
);
/** Joined both ways: a tag may split a date, or be all that parts it from the word before. */
const holdsDate = (parts: string[]): boolean =>
  DATE.test(shown(parts.join(''))) || DATE.test(shown(parts.join(' ')));

// Elements with no content, which wrap nothing.
const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);
const STRUCK = new Set(['del', 's', 'strike']);

/**
 * Whether a hidden or struck-out element stands on, in or around the tokens `first` to `last`. An end tag closes the
 * last open element of its name; one with no end tag is taken to reach the end of the page.
 */
function unseen(list: Token[], first: number, last: number): boolean {
  const open = new Map<string, { from: number; unseen: boolean }[]>();
  for (const [index, token] of list.entries()) {
    if (index > last) break;
    if (token.kind === 'text' || VOID.has(token.name)) continue;
    const stack = open.get(token.name) ?? [];
    open.set(token.name, stack);
    if (token.kind === 'open') {
      stack.push({ from: index, unseen: token.hidden || STRUCK.has(token.name) });
    } else if (stack.pop()?.unseen === true && index >= first) return true;
  }
  return [...open.values()].some((stack) => stack.some((element) => element.unseen));
}

/** The page's fuel table, or null when the page is not exactly the shape above. */
export function parseFuelPage(html: string): FuelTable | null {
  const list = tokens(html);
  if (list === null) return null;
  const [heading, ...otherHeadings] = fuelHeadings(list);
  if (heading === undefined || heading.after === null || otherHeadings.length > 0) return null;
  const effectiveOn = headingDate(heading.text);
  if (effectiveOn === null) return null;
  const [fuel, ...otherTables] = fuelTables(list);
  if (fuel === undefined || otherTables.length > 0 || holdsDate(fuel)) return null;
  const table = tableRows(list, heading.after);
  if (table === null || unseen(list, heading.from, table.end)) return null;
  const { rows } = table;
  const price = (label: string): number | null => {
    const row = rows.filter((cells) => cells[0] === label);
    if (row.length !== 1) return null;
    // Every cell after the label counts, so a second figure in the row is a shape not known.
    const match = PRICE.exec(shown((row[0] ?? []).slice(1).join(' ')));
    return match === null ? null : Number((match[1] ?? '').replaceAll(',', ''));
  };
  const ron95 = price('UNL 95');
  const ron98 = price('UNL 98');
  const diesel = price('Diesel');
  if (ron95 === null || ron98 === null || diesel === null) return null;
  return { effectiveOn, ron95, ron98, diesel };
}
