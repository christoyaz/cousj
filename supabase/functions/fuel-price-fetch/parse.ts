// The reader of IPT's "Weekly Fuel Prices" page (design 04 §7.7.1 step 1; 08 PR-8 "strict parsing"; B69). In doubt it
// gives null, and the database keeps the last price; what it accepts is listed, not what it refuses. It knows one
// shape: one heading "Weekly Fuel Prices DD / MM / YYYY", nothing but markup after it, then a table whose every cell
// is known: at most one first header row of "Type" and "Price", and rows "UNL 95", "UNL 98", "Diesel" (each once) and
// "Gas (LPG)" (passed over), each with one price ("2,845,000", with or without "L.L.") and at most one cell holding
// only the unit. No text stands in the table outside a cell. In, around and between the heading and the table only a
// few plain elements stand, with no inline style but a few harmless ones. Elsewhere on the page there is no other table
// naming a fuel, no fuel name followed by a price and no other dated "Weekly Fuel Prices". HTML a browser would read
// otherwise than this reader is refused too. Hiding by a style sheet, a class or a script is not seen. The figures
// are not judged here: the hard checks are svc.ingest_fuel_price's. No HTML is kept or rendered; the page is read in
// one pass, so a hostile one costs no more than its size.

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

/** A length of at most 99px, never negative. */
const SHORT = /^(?:0|[0-9]{1,2}px)$/;
const DARK = /^(?:black|navy|#[0-9]{3}|#[0-9]{6})$/;
const LIGHT = /^(?:white|transparent|#[c-f]{3}|#[c-f]{6})$/;
const sides = (value: string, auto: boolean): boolean => {
  const parts = value.split(' ');
  return parts.length <= 4 && parts.every((part) => SHORT.test(part) || (auto && part === 'auto'));
};
/** The inline properties that cannot hide a price, each with the values taken. Text is dark on a light ground. */
const SAFE_STYLES: [RegExp, (value: string) => boolean][] = [
  [/^color$/, (value) => DARK.test(value)],
  [/^background-color$/, (value) => LIGHT.test(value)],
  [/^width$/, (value) => /^(?:auto|(?:[5-9][0-9]|100)%|[1-9][0-9]{2,3}px)$/.test(value)],
  [/^text-align$/, (value) => /^(?:left|right|center|justify)$/.test(value)],
  [/^padding(?:-(?:top|right|bottom|left))?$/, (value) => sides(value, false)],
  [/^margin(?:-(?:top|right|bottom|left))?$/, (value) => sides(value, true)],
  [
    /^border(?:-(?:top|right|bottom|left|collapse|spacing|radius|color|style|width))*$/,
    (value) =>
      /^(?:(?:[0-9]px|0|collapse|separate|solid|dashed|none|#[0-9a-f]{3,6}|black|gray) ?){1,4}$/.test(
        value,
      ),
  ],
  [/^font-family$/, (value) => /^[a-z0-9 ,'"-]+$/.test(value)],
  [/^font-weight$/, (value) => /^(?:normal|bold|[1-9]00)$/.test(value)],
];

/** Whether every declaration is a safe one. An entity, an escape or a comment matches no value or name. */
function safeStyle(style: string): boolean {
  return style.split(';').every((declaration) => {
    if (declaration.trim() === '') return true;
    const [property = '', value, ...more] = declaration.toLowerCase().split(':');
    const text = value?.replace(/\s+/g, ' ').trim() ?? '';
    return (
      more.length === 0 &&
      SAFE_STYLES.some(([name, takes]) => name.test(property.trim()) && takes(text))
    );
  });
}

/** The sticky match at `from`, or ''. */
function matchAt(pattern: RegExp, html: string, from: number): string {
  pattern.lastIndex = from;
  return pattern.exec(html)?.[0] ?? '';
}

/**
 * The rest of a tag from `from`: where it ends (after its '>'), whether it may hide its element and whether it has a
 * style. Null when it never ends, or holds a quote where a browser would take it as part of a name or a value.
 */
function restOfTag(
  html: string,
  from: number,
): { end: number; hidden: boolean; styled: boolean } | null {
  let at = from;
  let hidden = false;
  let styled = false;
  for (;;) {
    at += matchAt(BETWEEN, html, at).length;
    if (at >= html.length) return null;
    if (html[at] === '>') return { end: at + 1, hidden, styled };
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
    styled ||= name === 'style';
    if (['hidden', 'aria-hidden', 'popover'].includes(name)) hidden = true;
    if (name === 'style' && !safeStyle(value)) hidden = true;
  }
}

/** The page as tags and texts, without comments, scripts and the like; null for HTML not surely read. */
function tokens(html: string): Token[] | null {
  const out: Token[] = [];
  let at = 0;
  // Inside <svg> or <math> a browser reads the content of a <style> and the like as markup.
  let foreign = 0;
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
    if (html.startsWith('<![', next)) return null;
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
    if (name === 'svg' || name === 'math') foreign = Math.max(0, foreign + (open ? 1 : -1));
    if (open && RAW.has(name)) {
      if (foreign > 0) return null;
      const close = new RegExp(`</${name}[\\s>/]`, 'gi');
      close.lastIndex = at;
      const end = close.exec(html);
      if (end === null) return null;
      // A template in a template ends later than its first end tag.
      if (name === 'template' && /<template[\s/>]/i.test(html.slice(at, end.index))) return null;
      // After "<!--", a "<script" makes a browser pass over the next "</script>".
      const script = name === 'script' ? html.slice(at, end.index) : '';
      if (script.includes('<!--') && /<script/i.test(script)) return null;
      const after = restOfTag(html, end.index + name.length + 2);
      if (after === null) return null;
      at = after.end;
      // The element stays, without its content.
      out.push({ kind: 'open', name, hidden: rest.hidden }, { kind: 'close', name });
      continue;
    }
    const hidden = rest.hidden || (rest.styled && (name === 'col' || name === 'colgroup'));
    // A browser gives the attributes of a later <html> or <body> to the first one.
    if (open && hidden && (name === 'html' || name === 'body')) return null;
    out.push(open ? { kind: 'open', name, hidden } : { kind: 'close', name });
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

/**
 * The table that follows `from`, with only markup before it: its rows, each the shown texts of its cells, where it
 * starts and ends; null for a shape not known.
 */
function tableRows(
  list: Token[],
  from: number,
): { rows: string[][]; start: number; end: number } | null {
  const rows: string[][] = [];
  let start: number | null = null;
  let cell: string[] | null = null;
  const endCell = () => {
    // A tag parts what stands on its two sides, so it never makes a number or a name longer.
    if (cell !== null) rows.at(-1)?.push(shown(cell.join(' ')));
    cell = null;
  };
  for (let index = from; index < list.length; index += 1) {
    const token = list[index];
    if (token === undefined) break;
    if (token.kind === 'text') {
      if (cell !== null) cell.push(token.text);
      else if (shown(token.text) !== '') return null;
      continue;
    }
    if (token.name === 'table') {
      if (token.kind === 'close') {
        if (start === null) continue;
        endCell();
        return { rows, start, end: index };
      }
      start = index;
    } else if (start !== null && token.name === 'tr') {
      endCell();
      if (token.kind === 'open') rows.push([]);
    } else if (start !== null && (token.name === 'td' || token.name === 'th')) {
      endCell();
      if (token.kind === 'open') cell = [];
    }
  }
  return null;
}

const FUEL = /UNL ?9[58]|unleaded|diesel|mazout|gasoil|essence|benzine|octane/i;
const FUEL_PRICE =
  /(?:UNL ?9[58]|unleaded(?: ?9[58])?|diesel)[^0-9]{0,30}[0-9]{1,3}(?:,[0-9]{3})+/i;
const DATED_TITLE = /weekly fuel prices[^a-z0-9]{0,20}[0-9]/i;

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
// What may hold the heading and the table, and what may stand in and between them, the heading's own tag apart: so
// no table stands in the fuel table and no other heading before it.
const AROUND = new Set([
  'html',
  'body',
  'div',
  'section',
  'article',
  'main',
  'center',
  'span',
  'p',
]);
const WITHIN = new Set([
  ...['div', 'span', 'p', 'b', 'strong', 'small', 'em', 'br'],
  ...['table', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption'],
]);
// Elements whose content a visitor may not see.
const UNSEEN = new Set([
  ...['del', 's', 'strike', 'details', 'dialog', 'canvas', 'video', 'object'],
  ...['select', 'option', 'svg', 'math', 'bdo'],
]);

/**
 * Whether only plain elements stand in and around the tokens of the heading (`first`), the table (`table`) and what
 * is between them, up to `last`. An end tag that is not the innermost element's own may be ignored by a browser, so
 * one that would end a hidden or unseen element is refused wherever it stands.
 */
function plain(list: Token[], first: number, table: number, last: number): boolean {
  const open: { name: string; unseen: boolean }[] = [];
  const count = new Map<string, number>();
  const around = () => open.every((element) => AROUND.has(element.name) && !element.unseen);
  for (const [index, token] of list.entries()) {
    if (index > last) break;
    if (token.kind === 'text') continue;
    if (index === first || index === table) {
      // The elements still open here hold the heading or the table.
      if (!around()) return false;
    }
    if (token.kind === 'open') {
      const unseen = token.hidden || UNSEEN.has(token.name);
      const known = WITHIN.has(token.name) || index === first;
      if (index >= first && (unseen || !known)) return false;
      if (VOID.has(token.name)) continue;
      open.push({ name: token.name, unseen });
      count.set(token.name, (count.get(token.name) ?? 0) + 1);
      continue;
    }
    // A browser keeps what follows </html> and </body> inside them.
    if (token.name === 'html' || token.name === 'body' || !count.get(token.name)) continue;
    let element = open.pop();
    const misplaced = element?.name !== token.name;
    while (element !== undefined) {
      count.set(element.name, (count.get(element.name) ?? 1) - 1);
      if (misplaced && element.unseen) return false;
      if (element.name === token.name) break;
      element = open.pop();
    }
  }
  return true;
}

/** Whether another fuel price, fuel table or dated fuel title stands outside the heading and the table read. */
function rivals(list: Token[], heading: Heading, start: number, end: number): boolean {
  const rest = list.filter(
    (_, index) =>
      (index < heading.from || index >= (heading.after ?? 0)) && (index < start || index > end),
  );
  const text = shown(rest.map((token) => (token.kind === 'text' ? token.text : '')).join(' '));
  return FUEL_PRICE.test(text) || DATED_TITLE.test(text);
}

const HEADERS = new Set(['Type', 'Price']);
const GRADES = ['UNL 95', 'UNL 98', 'Diesel'];
const UNIT = /^(?:L\.L\.|LBP)$/;

/** The price of each row by its name; null when a row or a cell is not a known one. */
function prices(rows: string[][]): Map<string, number> | null {
  const found = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    if (index === 0 && row.length > 0 && row.every((cell) => HEADERS.has(cell))) continue;
    const [label = '', ...cells] = row;
    if (![...GRADES, 'Gas (LPG)'].includes(label) || found.has(label)) return null;
    // One price, and at most one cell that holds only the unit; an empty cell is neither.
    const figures = cells.filter((cell) => !UNIT.test(cell));
    const match = PRICE.exec(figures[0] ?? '');
    if (match === null || figures.length !== 1 || cells.length > 2) return null;
    found.set(label, Number((match[1] ?? '').replaceAll(',', '')));
  }
  return found;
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
  if (fuel === undefined || otherTables.length > 0) return null;
  const table = tableRows(list, heading.after);
  if (table === null || !plain(list, heading.from, table.start, table.end)) return null;
  if (rivals(list, heading, table.start, table.end)) return null;
  const found = prices(table.rows);
  const [ron95, ron98, diesel] = GRADES.map((grade) => found?.get(grade));
  if (ron95 === undefined || ron98 === undefined || diesel === undefined) return null;
  return { effectiveOn, ron95, ron98, diesel };
}
