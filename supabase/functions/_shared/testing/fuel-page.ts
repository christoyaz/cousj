// SYNTHETIC: this is NOT a copy of the IPT page. It was written by hand for the tests (B69), because the page could
// not be read where they were written. It holds only what design 04 §7.7.1 and research 11 §1.1 record of the page seen
// on 27 Sep 2026: the heading with its date in a <span>, and a table with the rows UNL 95, UNL 98, Diesel and
// Gas (LPG) in L.L. per 20 L, with that day's values. The layout around them (the header row, where "L.L." stands, the
// attributes, the menu, the scripts) is a guess. A real page must replace it before features.pricing goes on.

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

// The second synthetic page: the STRUCTURE of the real page as the PC manager described it on 26 Dec 2026 (a comment
// on PR 1145), with invented markup, names, dates and figures. Nothing is copied from the page.
export const LAYOUT_HEADING =
  '<h5 class><span class><span><strong>Weekly Fuel Prices</strong></span> <span>25 / 09 / 2026</span></span></h5>';

const month = (name: string): string => {
  const days = [1, 2, 3, 4, 5, 6, 7]
    .map((day) => `<td><a href="javascript:pick('2945000${day}')">${day}</a></td>`)
    .join('');
  return `<table class="cal"><caption>${name} 2026<span style="display:none">picker</span></caption><thead><tr><th>Mo</th></tr></thead><tbody><tr>${days}</tr></tbody></table>`;
};

export const FILTER = `<div class="filter"><label for="d">Select a date</label><input type="text" id="d"><input type="hidden" value="1">
${month('August')}${month('September')}${month('October')}
<script>var series = [1000000, 2000000];</script></div>`;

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
  const arrow = cells.arrow ?? '<img src="/a.png" alt="">';
  return `<tr id="ctl00_${id}"><td>${label}</td><td><strong>${price} L.L.</strong></td><td>${arrow}</td><td>${
    cells.change ?? '<span></span>'
  }</td><td>${arrow}</td></tr>`;
}

export function layoutTable(
  rows: string = LAYOUT_ROWS.map((row) => layoutRow(row)).join('\n'),
): string {
  return `<div class="pricesTable addressSection"><table><tbody><tr><td colspan="5"></td></tr>\n${rows}</tbody></table></div>`;
}

export function layoutPage(
  parts: { heading?: string; filter?: string; table?: string } = {},
): string {
  return `<!DOCTYPE html>
<html><head><title>Synthetic test page</title></head>
<body><form method="post" action="./fuel-prices"><h1>Fuel Prices</h1>
${parts.heading ?? LAYOUT_HEADING}
${parts.filter ?? FILTER}
${parts.table ?? layoutTable()}
<h4>Fuel Prices</h4><a href="/x?id=12945000123">more</a></form></body></html>`;
}
