// SYNTHETIC: this is NOT a copy of the IPT page. It was written by hand for the tests (B69), because the page could
// not be read where they were written. It holds only what design 04 §7.7.1 and research 11 §1.1 record of the page seen
// on 27 Sep 2026: the heading with its date in a <span>, and a table with the rows UNL 95, UNL 98, Diesel and
// Gas (LPG) in L.L. per 20 L, with that day's values. The layout around them (the header row, where "L.L." stands, the
// attributes, the menu, the scripts) is a guess. The real page is not kept here (it is not ours to
// publish): a run of the reader on it is recorded in docs/gates/G-X3.md,
// and features.pricing stays off until the student accepts that (item 1 there).

export const ROWS: readonly (readonly [string, string])[] = [
  ['UNL 95', '2,845,000 L.L.'],
  ['UNL 98', '2,863,000 L.L.'],
  ['Diesel', '2,771,000 L.L.'],
  ['Gas (LPG)', '1,249,000 L.L.'],
];

export const HEADING = '<h5 class="title">Weekly Fuel Prices <span>25 / 09 / 2026</span></h5>';

export function table(rows: readonly (readonly string[])[] = ROWS): string {
  const body = rows
    .map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`)
    .join('\n');
  return `<table class="prices"><thead><tr><th>Type</th><th>Price</th></tr></thead><tbody>${body}</tbody></table>`;
}

export function syntheticPage(parts: { heading?: string; table?: string } = {}): string {
  return `<!DOCTYPE html>
<html lang="en"><head><title>Synthetic test page</title>
<style>h5 > span { color: #000 }</style>
<script>if (1 < 2) document.write("<h5>Weekly Fuel Prices <span>01 / 01 / 2020</span></h5>");</script></head>
<body><!-- <h5>Weekly Fuel Prices <span>02 / 01 / 2020</span></h5> -->
<nav><a href="#" title="a > b">Weekly Fuel Prices</a></nav>
${parts.heading ?? HEADING}
<div>
${parts.table ?? table()}
</div><h5>Subscribe</h5></body></html>`;
}

// The second synthetic page: the STRUCTURE of the real page as the PC manager described it on 26 Dec 2026 (comments
// on PR 1145), with the first page's date and prices and invented calendar months and attribute values. Its elements
// and attributes were matched by hand to the page read on 27 Dec 2026; nothing is copied from it.
export const LAYOUT_HEADING =
  '<h5 class><span class><span><strong>Weekly Fuel Prices</strong></span> <span>25 / 09 / 2026</span></span></h5>';

const caption = (text: string): string =>
  `<caption><span style='display:none;'>${text}</span></caption>`;
const arrow = (to: string): string => `<td><a id="n" class title="${to}" href="#">${to}</a></td>`;
const NAVIGATION = `<table id="n" cellspacing="0" class="nav" style="width:125px;">${caption('Title and navigation')}
<thead><tr style="display:none;"><th scope="col">Title and navigation</th></tr></thead>
<tbody><tr>${arrow('&lt;&lt;')}${arrow('&lt;')}<td id="t" class>September 2026</td>${arrow('&gt;')}${arrow('&lt;&lt;')}</tr></tbody></table>`;

// September 2026 as the widget shows it: six weeks from Monday 31 August.
const DATES = Array.from({ length: 42 }, (_, at) =>
  new Date(Date.UTC(2026, 7, 31 + at)).getUTCDate(),
);
const week = (number: number, at: number): string =>
  `<tr class><th id="w" scope="row">${number}</th>${DATES.slice(at * 7, at * 7 + 7)
    .map((day) => `<td class="rcOtherMonth" title="day"><a href="#">${day}</a></td>`)
    .join('')}</tr>`;
const DAYS = `<table id="d" class cellspacing="0" style="width:125px;">${caption('September 2026')}
<thead><tr class><th class scope="col">&nbsp;</th>${['M', 'T', 'W', 'T', 'F', 'S', 'S']
  .map((day) => `<th id="h" title="day" scope="col">${day}</th>`)
  .join('')}</tr></thead>
<tbody>${[36, 37, 38, 39, 40, 41].map(week).join('')}</tbody></table>`;

export const FILTER = `<div class><label class>Filter</label>
<div class><span class><input name="d" type="text" id="d" class PlaceHolder onclick="toggleCalendar(this);" /></span>
<div id="c"><table id="o" cellspacing="0" class>${caption('Calendar')}
<thead><tr><td class>${NAVIGATION}</td></tr></thead>
<tbody><tr><td class>${DAYS}</td></tr></tbody></table>
<input type="hidden" name="a" id="a" value="" /><input type="hidden" name="b" id="b" value="[]" />
</div></div></div>`;

/** The two date filters of the chart below the prices: the same calendar in other wrapping, its field filled. */
export const laterFilter = (label: string): string =>
  `<div><label>${label}</label><div><span><div><input type="text" value="01/06/2026" /></div></span><div><div>
${FILTER.slice(FILTER.indexOf('<table id="o"'), FILTER.lastIndexOf('<input type="hidden" name="a"'))}
<input type="hidden" value="x" /><input type="hidden" value="[]" /></div></div></div></div>`;
export const LATER = `<h2>Variation of Fuel Prices</h2>\n${laterFilter('From')}\n${laterFilter('To')}`;

export const LAYOUT_ROWS: readonly (readonly string[])[] = [
  ['tr95Octane', 'UNL 95', '2,845,000'],
  ['tr98Octane', 'UNL 98', '2,863,000'],
  ['trDiesel', 'Diesel', '2,771,000'],
  ['trGas', 'Gas (LPG)', '1,249,000'],
];

export function layoutRow(
  [id, label, price]: readonly string[],
  cells: { arrow?: string; change?: string } = {},
): string {
  const at = cells.arrow ?? '';
  return `<tr id="ctl00_${id}"><td>${label}</td><td> <strong class="highlighted">${price} L.L.</strong> </td><td class="arrowSign">${at} </td><td> ${
    cells.change ?? '<span class="small"></span>'
  } </td><td class="arrowSign">${at}</td></tr>`;
}

export function layoutTable(
  rows: string = LAYOUT_ROWS.map((row) => layoutRow(row)).join('\n'),
): string {
  return `<div id class="pricesTable addressSection">\n<table width="100%" border="0" cellpadding="0" cellspacing="0">\n<tr><td colspan="5"></td></tr>\n${rows}\n</table></div>`;
}

/** The ancestors of the real page, with the two inline styles it has. */
export function layoutPage(
  parts: { heading?: string; filter?: string; table?: string; later?: string } = {},
): string {
  return `<!DOCTYPE html>
<html><head><title>Synthetic test page</title></head>
<body><form method="post" action="./fuel-prices" onsubmit="return send();"><div><div style="height:100%;width:100%;">
<div style="border-width:1px;border-style:None;"><div><div><h1>Fuel Prices</h1>
${parts.heading ?? LAYOUT_HEADING}
${parts.filter ?? FILTER}
${parts.table ?? layoutTable()}
${parts.later ?? LATER}
<h4>Fuel Prices</h4><a href="/x?id=12945000123">more</a></div></div></div></div></div></form></body></html>`;
}
