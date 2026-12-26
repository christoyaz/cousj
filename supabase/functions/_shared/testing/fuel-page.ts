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
