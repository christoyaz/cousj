// The reader of IPT's "Weekly Fuel Prices" page (design 04 §7.7.1 step 1; 08 PR-8 "strict parsing"; B69). In doubt it
// gives null, and the database keeps the last price; what it accepts is listed, not what it refuses. It knows one
// shape: one heading "Weekly Fuel Prices DD / MM / YYYY"; after it at most the site's date filter, written out whole
// (`filterEnd`), and otherwise nothing but markup; then the one table of the page that names a fuel. Every cell of that
// table is in a row and known: at most one first row of "Type" and "Price" or of one empty cell, and rows "UNL 95",
// "UNL 98", "Diesel" (each once) and "Gas (LPG)" (passed over). A row has one price ("2,845,000", with or without
// "L.L.") and at most one cell holding only the unit, or, as on the site (seen 26 Dec 2026), the price, an empty cell,
// a change with its sign under 300,000 and an empty cell. The price is read only from the cell after the name, and no
// text stands in the table outside a cell. In and around the heading and the table only a few plain elements stand,
// with no inline style but a few harmless ones and no colour or ground attribute. The rest of the page is judged by
// shape, leaving out only whole tables that pass the same calendar test as the filter's: it holds no figure of a fuel
// price's size (millions, grouped or of seven digits and more), no entity this reader cannot decode, no other table
// naming a fuel, no fuel name followed by a price and no "weekly fuel price" title with a figure near it. Attribute
// values are not judged, but the filter's text field has no value and no figure in its placeholder. HTML a browser
// would read otherwise than this reader is refused too. Hiding by a style sheet, a class or a script is not seen. The
// figures read are not judged here: the hard checks are svc.ingest_fuel_price's. No HTML is kept or rendered; the page
// is read in one pass, so a hostile one costs no more than its size.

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
  | {
      kind: 'open';
      name: string;
      hidden: boolean;
      type?: string | undefined;
      valued?: boolean;
      merged?: boolean;
    }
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
  // The site's own, around everything: a block as high as its parent.
  [/^height$/, (value) => value === '100%'],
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

// An element with one of these may hide its text, or paint it like its ground.
const UNSURE = new Set([
  'hidden',
  'aria-hidden',
  'popover',
  'bgcolor',
  'text',
  'background',
  'rowspan',
]);

/**
 * The rest of a tag from `from`: where it ends (after its '>'), whether it may hide its element, whether it has a
 * style, whether it asks for a shadow root and whether it closes itself ("/>"). Null when it never ends, or holds a quote where a browser would take it as part of a name or a value.
 */
function restOfTag(
  html: string,
  from: number,
): {
  end: number;
  hidden: boolean;
  styled: boolean;
  shadow: boolean;
  selfClosed: boolean;
  type: string | undefined;
  valued: boolean;
  merged: boolean;
} | null {
  let at = from;
  let hidden = false;
  let styled = false;
  let shadow = false;
  let type: string | undefined;
  let valued = false;
  let merged = false;
  for (;;) {
    const between = matchAt(BETWEEN, html, at);
    at += between.length;
    if (at >= html.length) return null;
    if (html[at] === '>') {
      return {
        end: at + 1,
        hidden,
        styled,
        shadow,
        selfClosed: between.endsWith('/'),
        type,
        valued,
        merged,
      };
    }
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
    // A browser takes the first of two.
    if (name === 'type') type ??= value.toLowerCase();
    // A placeholder shows too: words only.
    valued ||= name === 'value' || (name === 'placeholder' && /[\p{N}&]/u.test(value));
    merged ||= name === 'rowspan' || name === 'colspan';
    shadow ||= name === 'shadowrootmode' || name === 'shadowroot';
    if (UNSURE.has(name)) hidden = true;
    if (name === 'style' && !safeStyle(value)) hidden = true;
  }
}

// HTML elements that leave <svg> or <math>, and those whose content is HTML again. Neither is followed here.
const LEAVES_FOREIGN = new Set([
  ...[
    'b',
    'big',
    'blockquote',
    'body',
    'br',
    'center',
    'code',
    'dd',
    'div',
    'dl',
    'dt',
    'em',
    'embed',
    'font',
  ],
  ...[
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'head',
    'hr',
    'i',
    'img',
    'li',
    'listing',
    'menu',
    'meta',
  ],
  ...['nobr', 'ol', 'p', 'pre', 'ruby', 's', 'small', 'span', 'strong', 'strike', 'sub', 'sup'],
  ...['table', 'tt', 'u', 'ul', 'var'],
  ...['foreignobject', 'desc', 'mi', 'mo', 'mn', 'ms', 'mtext', 'annotation-xml'],
]);

/** The page as tags and texts, without comments, scripts and the like; null for HTML not surely read. */
function tokens(html: string): Token[] | null {
  const out: Token[] = [];
  let at = 0;
  // Inside <svg> or <math> a browser reads the content of a <style> and the like as markup.
  const roots: string[] = [];
  // Where the open <template> began. Its content is read as HTML, to find where it ends, then dropped.
  let template: number | null = null;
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
    // A browser shows nothing of a page it takes as frames.
    if (open && (name === 'plaintext' || name === 'frameset')) return null;
    const root = name === 'svg' || name === 'math';
    if (roots.length > 0 && LEAVES_FOREIGN.has(name) && (open || name === 'p' || name === 'br')) {
      return null;
    }
    // There, and only there, "<path/>" is a whole element.
    if (open && rest.selfClosed && (root || roots.length > 0)) {
      out.push({ kind: 'open', name, hidden: rest.hidden }, { kind: 'close', name });
      continue;
    }
    if (root && open) roots.push(name);
    // The end tag of the other root is ignored by a browser, which stays inside this one.
    else if (root && roots.length > 0 && roots.pop() !== name) return null;
    if (name === 'template') {
      // A shadow root would show what stands in the template, in place of what is read here.
      if (rest.shadow || roots.length > 0 || (open && template !== null)) return null;
      if (open) template = out.push({ kind: 'open', name, hidden: rest.hidden });
      else {
        if (template !== null) out.splice(template);
        template = null;
        out.push({ kind: 'close', name });
      }
      continue;
    }
    if (open && RAW.has(name)) {
      if (roots.length > 0) return null;
      // Only HTML's own white space ends the name in an end tag.
      const close = new RegExp(`</${name}[\\t\\n\\f\\r />]`, 'gi');
      close.lastIndex = at;
      const end = close.exec(html);
      if (end === null) return null;
      // After "<!--", a "<script" makes a browser pass over the next "</script>".
      const script = name === 'script' ? html.slice(at, end.index) : '';
      if (script.includes('<!--') && /<script/i.test(script)) return null;
      const after = restOfTag(html, end.index + name.length + 2);
      if (after === null) return null;
      // The element stays, without its content, but for the two that show it as it stands.
      const text = name === 'textarea' || name === 'xmp' ? html.slice(at, end.index) : '';
      at = after.end;
      out.push({ kind: 'open', name, hidden: rest.hidden });
      if (text !== '') out.push({ kind: 'text', text });
      out.push({ kind: 'close', name });
      continue;
    }
    const hidden = rest.hidden || (rest.styled && (name === 'col' || name === 'colgroup'));
    // A browser gives the attributes of a later <html> or <body> to the first one.
    if (open && hidden && (name === 'html' || name === 'body')) return null;
    out.push(
      open
        ? { kind: 'open', name, hidden, type: rest.type, valued: rest.valued, merged: rest.merged }
        : { kind: 'close', name },
    );
  }
  return template === null ? out : null;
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

const SECTIONS = new Set(['thead', 'tbody', 'tfoot', 'caption', 'colgroup']);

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
  // Whether a <tr> is open: a browser makes a row for a cell without one, which is not followed here.
  let inRow = false;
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
    } else if (token.name === 'td' || token.name === 'th') {
      endCell();
      if (token.kind === 'open') {
        if (!inRow) return null;
        cell = [];
      }
    } else if (token.name === 'tr') {
      endCell();
      inRow = start !== null && token.kind === 'open';
      if (inRow) rows.push([]);
    } else if (SECTIONS.has(token.name)) {
      endCell();
      inRow = false;
    }
  }
  return null;
}

// The site's date filter, as described on 26 Dec 2026, written out whole: every element in its order and every text
// in its place. Its comments, spaces and attributes are left out of what is compared.
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTH = `(?:${MONTHS.join('|')}) 20[0-9]{2}`;
const el = (name: string, ...inside: string[]): string => `<${name}>${inside.join('')}</${name}>`;
const caption = (title: string) => el('caption', el('span', title));
const cell = (...inside: string[]) => el('td', ...inside);
const link = (text: string) => cell(el('a', text));
const WEEK = el('tr', el('th', '[0-9]{1,2}'), `(?:${link('[0-9]{1,2}')}){7}`);
const NAVIGATION = el(
  'table',
  caption('Title and navigation'),
  el('thead', el('tr', el('th', 'Title and navigation'))),
  el(
    'tbody',
    el(
      'tr',
      link('&lt;&lt;'),
      link('&lt;'),
      cell(`(?<month>${MONTH})`),
      link('&gt;'),
      // The site writes "<<" here, seen on 26 Dec 2026; ">>" is what it means.
      link('(?:&gt;&gt;|&lt;&lt;)'),
    ),
  ),
);
const DAYS = el(
  'table',
  caption('\\k<month>'),
  el(
    'thead',
    el('tr', el('th'), ...['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day) => el('th', day))),
  ),
  el('tbody', `(?<weeks>(?:${WEEK}){6})`),
);
const TABLE = el(
  'table',
  caption('Calendar'),
  el('thead', el('tr', cell(NAVIGATION))),
  el('tbody', el('tr', cell(DAYS))),
);
const CALENDAR_TABLE = new RegExp(`^${TABLE}$`);
const CALENDAR = new RegExp(
  `^${el(
    'div',
    el('label', 'Filter'),
    el('div', el('span', '<field>'), el('div', TABLE, '(?:<hidden>){0,4}')),
  )}$`,
);

/** Whether the six weeks are the month's: days in a row from its first Monday or the one before, weeks in turn. */
function ofMonth(month: string, weeks: string): boolean {
  const [name = '', year = ''] = month.split(' ');
  const first = Date.UTC(Number(year), MONTHS.indexOf(name), 1);
  const monday = 1 - ((new Date(first).getUTCDay() + 6) % 7);
  const numbers = [...weeks.matchAll(/<th>([0-9]+)</g)].map((match) => Number(match[1]));
  const days = [...weeks.matchAll(/<a>([0-9]+)</g)].map((match) => Number(match[1]));
  const inTurn = numbers.every((number, at) => {
    const last = numbers[at - 1];
    if (last === undefined) return number >= 1 && number <= 53;
    // A year's first days are week 1, or 2 where 1 January had a week of its own.
    return number === last + 1 || (number >= 1 && number <= 2 && last >= 52);
  });
  return (
    inTurn &&
    [monday, monday - 7].some((start) =>
      days.every(
        (day, at) =>
          day === new Date(Date.UTC(Number(year), MONTHS.indexOf(name), start + at)).getUTCDate(),
      ),
    )
  );
}

/**
 * The end of the date filter when one stands first after the heading: a <div> that closes before the price table at
 * `table`. -1 when there is none; null when it holds anything not listed. It is strictly nested and holds only
 * elements a browser leaves where they are written, so what is judged here is what a visitor sees.
 */
function filterEnd(list: Token[], from: number, table: number): number | null {
  let start = from;
  for (let token = list[start]; token?.kind === 'text' && shown(token.text) === '';) {
    token = list[++start];
  }
  const first = list[start];
  if (first?.kind !== 'open' || first.name !== 'div') return -1;
  let depth = 0;
  let end = -1;
  for (let index = start; index < table && end === -1; index += 1) {
    const token = list[index];
    if (token?.kind === 'text' || token?.name !== 'div') continue;
    depth += token.kind === 'open' ? 1 : -1;
    if (depth === 0) end = index;
  }
  // Still open at the table: a wrapper of it, which `plain` judges.
  if (end === -1) return -1;
  return isCalendar(list, start, end, CALENDAR) ? end : null;
}

/**
 * Whether the elements from `start` to `end` are exactly what `shape` writes out, with a month's own days: strictly
 * nested, with no merged cell and no field that shows a value.
 */
function isCalendar(list: Token[], start: number, end: number, shape: RegExp): boolean {
  const open: string[] = [];
  let said = '';
  // The text since the last tag: a comment parts no word.
  let text = '';
  for (let index = start; index <= end; index += 1) {
    const token = list[index];
    if (token === undefined) return false;
    if (token.kind === 'text') {
      // Written raw, it could pass for a tag in what is compared.
      if (/[<>]/.test(token.text)) return false;
      text += token.text;
      continue;
    }
    said += shown(text);
    text = '';
    if (token.kind === 'close') {
      // Closed as written, so that a browser builds what is compared.
      if (open.pop() !== token.name) return false;
      said += `</${token.name}>`;
    } else {
      if (token.merged) return false;
      if (token.name !== 'input') {
        said += `<${token.name}>`;
        open.push(token.name);
      } else if (token.type === 'hidden') said += '<hidden>';
      // A text field shows its value.
      else if (token.type === 'text' && !token.valued) said += '<field>';
      else return false;
    }
    // Longer than the calendar can be.
    if (said.length > 8000) return false;
  }
  const match = open.length === 0 ? shape.exec(said) : null;
  const { month, weeks } = match?.groups ?? {};
  return month !== undefined && weeks !== undefined && ofMonth(month, weeks);
}

// More tags, texts and comments than a calendar table has.
const CALENDAR_TOKENS = 2000;

/**
 * Where each whole calendar table stands, wherever it is: the site has two more below the prices. Its days run
 * together would read as a long figure, and it says nothing but its month and days.
 */
function calendarTables(list: Token[]): Map<number, number> {
  const found = new Map<number, number>();
  // What was judged once is not read again, so that nested starts cost no more than the page.
  let past = -1;
  for (const [start, token] of list.entries()) {
    if (start <= past) continue;
    if (token.kind !== 'open' || token.name !== 'table') continue;
    // Only what starts as the calendar does is read through.
    const head = list
      .slice(start + 1, start + 8)
      .filter((next) => next.kind !== 'text' || shown(next.text) !== '');
    const [first, second, third] = head;
    if (first?.kind !== 'open' || first.name !== 'caption') continue;
    if (second?.kind !== 'open' || second.name !== 'span') continue;
    if (third?.kind !== 'text' || shown(third.text) !== 'Calendar') continue;
    let depth = 0;
    for (let end = start; end < start + CALENDAR_TOKENS && end < list.length; end += 1) {
      const next = list[end];
      if (next === undefined || next.kind === 'text' || next.name !== 'table') continue;
      depth += next.kind === 'open' ? 1 : -1;
      if (depth === 0) {
        if (isCalendar(list, start, end, CALENDAR_TABLE)) found.set(start, end);
        past = end;
        break;
      }
    }
  }
  return found;
}

const FUEL = /UNL ?9[58]|unleaded|diesel|mazout|gasoil|essence|benzine|octane/i;
const FUEL_PRICE =
  /(?:UNL ?9[58]|unleaded(?: ?9[58])?|diesel)[^0-9]{0,30}[0-9]{1,3}(?:,[0-9]{3})+/i;
const DATED_TITLE = /weekly\W*fuel\W*price[^]{0,40}?\p{Nd}/iu;
// A figure of a fuel price's size: millions grouped by commas, dots, spaces or the like, or seven digits and more.
const MILLIONS = /\p{Nd}{1,3}(?: ?[,.'’٬· ] ?\p{Nd}{3}){2,}|\p{Nd}{7}/u;

// The named entities decoded outside what is read; none of them is a digit.
const ENTITIES: Readonly<Record<string, string>> = {
  ...{ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ' },
  ...{ thinsp: ' ', comma: ',', period: '.', copy: '©', reg: '®', trade: '™', middot: '·' },
  ...{ bull: '•', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“' },
  ...{ rdquo: '”', laquo: '«', raquo: '»', larr: '←', rarr: '→', times: '×', deg: '°' },
  ...{ eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç' },
};

/** A text with its entities decoded; null when one of them is not surely read. */
function decoded(text: string): string | null {
  // A browser reads these without their ';' too: one shows nothing, one parts a figure.
  let unsure = /&shy|&middot(?!;)/i.test(text);
  const out = text
    // A browser reads these without their ';' too.
    .replace(/&(?:#[xX]([0-9a-fA-F]+)|#([0-9]+)|nbsp);?/g, (_, hex?: string, decimal?: string) => {
      if (hex === undefined && decimal === undefined) return ' ';
      const code = hex === undefined ? Number(decimal) : parseInt(hex, 16);
      // A browser reads 128 to 159 as other characters.
      if (code > 0x10ffff || (code >= 128 && code <= 159)) {
        unsure = true;
        return '';
      }
      return String.fromCodePoint(code);
    })
    .replace(/&([a-zA-Z][a-zA-Z0-9]*);/g, (_, name: string) => {
      const value = Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : undefined;
      unsure ||= value === undefined;
      return value ?? '';
    });
  return unsure ? null : out;
}

/** Where every table that names a fuel opens; a table's own text, not that of the tables in it. */
function fuelTables(list: Token[]): number[] {
  const open: { at: number; parts: string[] }[] = [];
  const found: number[] = [];
  const end = (table: { at: number; parts: string[] } | undefined) => {
    if (table !== undefined && FUEL.test(shown(table.parts.join('')))) found.push(table.at);
  };
  for (const [index, token] of list.entries()) {
    if (token.kind === 'text') open.at(-1)?.parts.push(token.text);
    else if (token.name === 'table') {
      if (token.kind === 'open') open.push({ at: index, parts: [] });
      else end(open.pop());
    }
  }
  for (const table of open) end(table);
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
  'form',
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
  ...['audio', 'datalist', 'meter', 'progress', 'rp'],
  // Misnested, a browser carries its colour on past where it closes.
  'font',
]);

/**
 * Whether only plain elements stand in and around the tokens of the heading (`first`), the table (`table`) and what
 * is between them, up to `last`. An end tag that is not the innermost element's own may be ignored by a browser, so
 * one that would end a hidden or unseen element is refused wherever it stands.
 */
function plain(
  list: Token[],
  first: number,
  filter: { from: number; to: number },
  table: number,
  last: number,
): boolean {
  const open: { name: string; unseen: boolean }[] = [];
  const count = new Map<string, number>();
  // How many of the open elements are unseen, kept so that no tag costs a walk of the stack.
  let unseenOpen = 0;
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
      // The date filter is `filterEnd`'s to judge.
      const listed = index >= filter.from && index <= filter.to;
      if (index >= first && !listed && (unseen || !known)) return false;
      if (VOID.has(token.name)) continue;
      open.push({ name: token.name, unseen });
      if (unseen) unseenOpen += 1;
      count.set(token.name, (count.get(token.name) ?? 0) + 1);
      continue;
    }
    // A browser keeps what follows </html> and </body> inside them.
    if (token.name === 'html' || token.name === 'body' || !count.get(token.name)) continue;
    let element = open.pop();
    const misplaced = element?.name !== token.name;
    // A browser may ignore it, so nothing hidden that is still open may be taken as closed by it.
    if (misplaced && unseenOpen > 0) return false;
    while (element !== undefined) {
      count.set(element.name, (count.get(element.name) ?? 1) - 1);
      if (element.unseen) unseenOpen -= 1;
      if (element.name === token.name) break;
      element = open.pop();
    }
  }
  return true;
}

/** Whether what stands outside the heading and the table read could hold another fuel price. */
function rivals(
  list: Token[],
  heading: Heading,
  filter: { from: number; to: number },
  start: number,
  end: number,
): boolean {
  // Three stretches, before, between and after what is read, so that nothing on two sides of it is taken as near.
  const stretches: string[][] = [[]];
  let skipped = false;
  const calendars = calendarTables(list);
  // The last token of the calendar table being left out.
  let calendar = -1;
  for (const [index, token] of list.entries()) {
    calendar = calendars.get(index) ?? calendar;
    // Left out, and parting nothing: what stands on its two sides is still read together.
    if (index <= calendar) continue;
    const read =
      (index >= heading.from && index < (heading.after ?? 0)) ||
      // Listed text only: days and a month, which run together would read as one long figure.
      (index >= filter.from && index <= filter.to) ||
      (index >= start && index <= end);
    if (read) skipped = true;
    else if (token.kind === 'text') {
      if (skipped) stretches.push([]);
      skipped = false;
      stretches.at(-1)?.push(token.text);
    }
  }
  // Parted by their tags, then not: a figure or a title may be cut by one.
  return stretches.some((texts) =>
    [' ', ''].some((gap) => {
      const text = decoded(texts.join(gap));
      if (text === null) return true;
      // Characters nobody sees, such as a soft hyphen, cut no figure.
      const seen = shown(text.replace(/\p{Cf}/gu, ''));
      return MILLIONS.test(seen) || FUEL_PRICE.test(seen) || DATED_TITLE.test(seen);
    }),
  );
}

const HEADERS = new Set(['Type', 'Price']);
const GRADES = ['UNL 95', 'UNL 98', 'Diesel'];
const UNIT = /^(?:L\.L\.|LBP)$/;
// The site's change beside the price: nothing, or a figure with its sign, far from any price. Never read.
const CHANGE = /^(?:(?:[+\-−–] ?(?:[12]?[0-9]{1,2},)?[0-9]{3}|0)(?: ?(?:L\.L\.|LBP))?)?$/;

/** The price of each row by its name; null when a row or a cell is not a known one. */
function prices(rows: string[][]): Map<string, number> | null {
  const found = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    if (index === 0 && row.length > 0 && row.every((cell) => HEADERS.has(cell))) continue;
    // The site's first row is one empty cell.
    if (index === 0 && row.length === 1 && row[0] === '') continue;
    const [label = '', ...cells] = row;
    if (![...GRADES, 'Gas (LPG)'].includes(label) || found.has(label)) return null;
    // Four cells are the site's: price, empty, change, empty. Otherwise one price, and at most one cell that holds
    // only the unit; an empty cell is neither.
    const [price = '', arrow, change = '', last] = cells;
    const site = cells.length === 4 && arrow === '' && CHANGE.test(change) && last === '';
    const figures = site ? [price] : cells.filter((cell) => !UNIT.test(cell));
    const match = PRICE.exec(figures[0] ?? '');
    if (match === null || figures.length !== 1 || (!site && cells.length > 2)) return null;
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
  if (fuel === undefined || otherTables.length > 0 || fuel < heading.after) return null;
  const end = filterEnd(list, heading.after, fuel);
  if (end === null) return null;
  const filter = end === -1 ? { from: 0, to: -1 } : { from: heading.after, to: end };
  const table = tableRows(list, end === -1 ? heading.after : end + 1);
  if (table === null || table.start !== fuel) return null;
  if (!plain(list, heading.from, filter, table.start, table.end)) return null;
  if (rivals(list, heading, filter, table.start, table.end)) return null;
  const found = prices(table.rows);
  const [ron95, ron98, diesel] = GRADES.map((grade) => found?.get(grade));
  if (ron95 === undefined || ron98 === undefined || diesel === undefined) return null;
  return { effectiveOn, ron95, ron98, diesel };
}
