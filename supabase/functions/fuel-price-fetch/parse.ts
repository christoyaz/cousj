// The reader of IPT's "Weekly Fuel Prices" page (design 04 §7.7.1 step 1; 08 PR-8 "strict parsing"; B69). It knows one
// shape: one heading "Weekly Fuel Prices DD / MM / YYYY", then, before any other heading, a table in which the rows
// UNL 95, UNL 98 and Diesel each stand once and hold one price ("2,845,000", with or without "L.L."). Anything else is
// null: a failed fetch the admins hear of, never a guessed price. Other rows (the gas cylinder) are passed over. The
// figures are not judged here: the hard checks are svc.ingest_fuel_price's. No HTML is kept or rendered; the page is
// read in one pass, so a hostile one costs no more than its size.

export interface FuelTable {
  /** The table's date, YYYY-MM-DD. */
  effectiveOn: string;
  /** LBP per 20 L. */
  ron95: number;
  ron98: number;
  diesel: number;
}

type Token = { kind: 'text'; text: string } | { kind: 'open' | 'close'; name: string };

const TAG = /<(\/?)([a-z][a-z0-9]*)/iy;
const RAW = new Set(['script', 'style', 'textarea', 'title', 'noscript', 'template', 'iframe']);

/** Where the tag that starts at `from` ends (after its '>'), past quoted attribute values; -1 if it never does. */
function tagEnd(html: string, from: number): number {
  let quote = '';
  for (let index = from; index < html.length; index += 1) {
    const character = html[index] ?? '';
    if (quote !== '') {
      if (character === quote) quote = '';
    } else if (character === '"' || character === "'") quote = character;
    else if (character === '>') return index + 1;
  }
  return -1;
}

/** The page as tags and texts, without comments, scripts and the like; null when one of them never ends. */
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
      const end = html.indexOf('-->', next + 4);
      if (end === -1) return null;
      at = end + 3;
      continue;
    }
    TAG.lastIndex = next;
    const tag = TAG.exec(html);
    if (tag === null && !/[!?/]/.test(html[next + 1] ?? '')) {
      out.push({ kind: 'text', text: '<' });
      at = next + 1;
      continue;
    }
    at = tagEnd(html, tag === null ? next + 1 : TAG.lastIndex);
    if (at === -1) return null;
    if (tag === null) continue; // the doctype, or a stray declaration
    const name = (tag[2] ?? '').toLowerCase();
    const open = tag[1] === '';
    if (open && RAW.has(name)) {
      const close = new RegExp(`</${name}[\\s>/]`, 'gi');
      close.lastIndex = at;
      const end = close.exec(html);
      if (end === null) return null;
      at = tagEnd(html, end.index + name.length + 2);
      if (at === -1) return null;
      continue;
    }
    out.push({ kind: open ? 'open' : 'close', name });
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

/** Every heading that carries a date, with the token after it. */
function datedHeadings(list: Token[]): { date: string; after: number }[] {
  const found: { date: string; after: number }[] = [];
  let parts: string[] | null = null;
  for (const [index, token] of list.entries()) {
    if (token.kind === 'text') parts?.push(token.text);
    else if (isHeading(token.name)) {
      if (token.kind === 'close' && parts !== null) {
        const date = headingDate(shown(parts.join('')));
        if (date !== null) found.push({ date, after: index + 1 });
      }
      parts = token.kind === 'open' ? [] : null;
    }
  }
  return found;
}

/** The rows of the first table from `from`, each the shown texts of its cells; null for a shape not known. */
function tableRows(list: Token[], from: number): string[][] | null {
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
        return rows;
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

/** The page's fuel table, or null when the page is not exactly the shape above. */
export function parseFuelPage(html: string): FuelTable | null {
  const list = tokens(html);
  if (list === null) return null;
  const headings = datedHeadings(list);
  const heading = headings[0];
  if (heading === undefined || headings.length > 1) return null;
  const rows = tableRows(list, heading.after);
  if (rows === null) return null;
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
  return { effectiveOn: heading.date, ron95, ron98, diesel };
}
