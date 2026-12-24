// The IPT page reader (design 04 §7.7.1 step 1; 08 PR-8 "strict parsing"; B69): one dated heading, one table, one price
// a grade, or nothing. The pages are SYNTHETIC (./synthetic-page.ts): they prove the rules, not that IPT's page has
// this shape.
import assert from 'node:assert/strict';
import { parseFuelPage } from './parse.ts';
import { HEADING, ROWS, syntheticPage, table } from './synthetic-page.ts';

const EXPECTED = { effectiveOn: '2026-09-25', ron95: 2845000, ron98: 2863000, diesel: 2771000 };
const without = (label: string) => ROWS.filter((row) => row[0] !== label);
const withRow = (label: string, ...cells: string[]) =>
  syntheticPage({ table: table(ROWS.map((row) => (row[0] === label ? cells : row))) });

Deno.test('reads the date and the three grades of the synthetic page', () => {
  assert.deepEqual(parseFuelPage(syntheticPage()), EXPECTED);
});

Deno.test('reads the same table in the harmless variants of its HTML', () => {
  const variants: Record<string, string> = {
    'no unit': withRow('UNL 95', 'UNL 95', '2,845,000'),
    'the unit in its own cell': withRow('UNL 95', 'UNL 95', '2,845,000', 'L.L.'),
    'the unit first': withRow('UNL 95', 'UNL 95', 'LBP 2,845,000'),
    'markup and hard spaces in the cells': withRow(
      'UNL 95',
      ' <b>UNL&nbsp;95</b> ',
      '&#160;2,845,000<small>&nbsp;L.L.</small>',
    ),
    'a row header': syntheticPage().replace('<td>Diesel</td>', '<th scope="row">Diesel</th>'),
    'the end tags HTML lets out': syntheticPage().replace(/<\/t[dhr]>/g, ''),
    'capitals in the tags': syntheticPage().replace(/<(\/?)(table|tr|td|h5)\b/g, (tag) =>
      tag.toUpperCase(),
    ),
    'a date without spaces': syntheticPage().replace('25 / 09 / 2026', '25/09/2026'),
    'a heading with no date before it': syntheticPage({
      heading: `<h1>Weekly Fuel Prices</h1>${HEADING}`,
    }),
    'another table before the heading': syntheticPage({
      heading: `${table([['UNL 95', '1,000,000']])}${HEADING}`,
    }),
    'another table after it': syntheticPage({
      table: `${table()}${table([['UNL 95', '1,000,000']])}`,
    }),
  };
  for (const [name, page] of Object.entries(variants)) {
    assert.deepEqual(parseFuelPage(page), EXPECTED, name);
  }
});

Deno.test('a wrong figure is read as it stands: the database refuses it (research 11 §1.3)', () => {
  assert.equal(parseFuelPage(withRow('UNL 95', 'UNL 95', '143,300 L.L.'))?.ron95, 143300);
});

Deno.test('any shape it does not know gives no table', () => {
  const pages: Record<string, string> = {
    empty: '',
    'not the page': '<html><body><h1>Just a moment...</h1></body></html>',
    'no heading': syntheticPage({ heading: '' }),
    'the heading in other words': syntheticPage().replaceAll('Weekly Fuel', 'Fuel'),
    'two dated headings': syntheticPage({ heading: `${HEADING}${HEADING}` }),
    'no date': syntheticPage({ heading: '<h5>Weekly Fuel Prices</h5>' }),
    'a day that does not exist': syntheticPage().replace('25 / 09', '31 / 09'),
    'a month that does not exist': syntheticPage().replace('25 / 09', '09 / 25'),
    'a year of two digits': syntheticPage().replace('/ 2026', '/ 26'),
    'more words after the date': syntheticPage().replace('2026</span>', '2026</span> (draft)'),
    'no table': syntheticPage({ table: '<p>UNL 95 2,845,000</p>' }),
    'a table inside the table': withRow('Diesel', 'Diesel', table()),
    'a heading before the table': syntheticPage({ table: `<h5>Archive</h5>${table()}` }),
    'a table that never ends': syntheticPage().replace('</table>', ''),
    'a comment that never ends': syntheticPage({ table: `<!-- ${table()}` }).replaceAll('-->', ''),
    'a tag that never ends': `${syntheticPage()}<a title="`,
    'a script that never ends': `${syntheticPage()}<script>`,
    'a grade missing': syntheticPage({ table: table(without('Diesel')) }),
    'a grade twice': syntheticPage({ table: table([...ROWS, ['UNL 95', '2,845,000']]) }),
    'a grade renamed': withRow('UNL 95', 'UNL 95 (E10)', '2,845,000'),
    'two prices in a row': withRow('UNL 95', 'UNL 95', '2,845,000', '2,834,000'),
    'a change beside the price': withRow('UNL 95', 'UNL 95', '2,845,000', '+11,000'),
    'an old price struck out': withRow('UNL 95', 'UNL 95', '<del>2,834,000</del>2,845,000'),
    'another currency': withRow('UNL 95', 'UNL 95', '$ 2,845,000'),
    'dots for commas': withRow('UNL 95', 'UNL 95', '2.845.000'),
    'commas out of place': withRow('UNL 95', 'UNL 95', '28,45,000'),
    'no commas': withRow('UNL 95', 'UNL 95', '2845000'),
    decimals: withRow('UNL 95', 'UNL 95', '2,845,000.50'),
    'a minus': withRow('UNL 95', 'UNL 95', '-2,845,000'),
    'a figure past any price': withRow('UNL 95', 'UNL 95', '2,845,000,000,000,000,000'),
    'digits of another script': withRow('UNL 95', 'UNL 95', '٢,٨٤٥,٠٠٠'),
    'no price': withRow('UNL 95', 'UNL 95', ''),
  };
  for (const [name, page] of Object.entries(pages)) {
    assert.equal(parseFuelPage(page), null, name);
  }
});

Deno.test('a hostile page of 2 MB is read in one pass, whatever it repeats', () => {
  const size = 2_000_000;
  for (const piece of [
    '<',
    '<!--',
    '<a "',
    '<script>',
    '<h5>',
    '<table>',
    '<td>',
    '&',
    ' ',
    '1,',
  ]) {
    const page = syntheticPage({ table: piece.repeat(Math.floor(size / piece.length)) });
    const started = performance.now();
    parseFuelPage(page);
    assert.ok(performance.now() - started < 3000, piece);
  }
});
