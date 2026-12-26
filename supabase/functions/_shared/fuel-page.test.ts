// The IPT page reader (design 04 §7.7.1 step 1; 08 PR-8 "strict parsing"; B69): one dated heading, one table, one price
// a grade, or nothing. The pages are SYNTHETIC (./testing/fuel-page.ts): they prove the rules, not that IPT's page has
// this shape.
import assert from 'node:assert/strict';
import { parseFuelPage } from './fuel-page.ts';
import {
  FILTER,
  LATER,
  HEADING,
  LAYOUT_HEADING,
  LAYOUT_ROWS,
  layoutPage,
  layoutRow,
  layoutTable,
  ROWS,
  syntheticPage,
  table,
} from './testing/fuel-page.ts';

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
      heading: `${table([['Gas', 'cylinders']])}${HEADING}`,
    }),
    'another table after it': syntheticPage({
      table: `${table()}${table([['Gas', '12,000']])}`,
    }),
    'hidden things that are closed before the heading, or come after the table': syntheticPage({
      heading: `<div hidden><div>menu</div></div><div style="display: none">x</div><del>old</del>${HEADING}`,
      table: `${table()}<div aria-hidden="true">popup</div><s>gone</s>`,
    }),
    'a hidden input and a hidden image, which wrap nothing': syntheticPage({
      heading: `<input type="hidden" value="1"><img hidden src=x.png>${HEADING}`,
    }),
    'an unquoted link with no quote in it': syntheticPage({
      heading: `<a href=/ipt/en?a=b>Home</a>${HEADING}`,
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

const OLD = table(ROWS.map((row) => [row[0] ?? '', '1,000,000']));
const HIDDEN = [
  'hidden',
  'aria-hidden="true"',
  'style="display:none"',
  'style="color:red; DISPLAY : none !important"',
  'style="visibility: hidden"',
];
const refused = (pages: Record<string, string>) => {
  for (const [name, page] of Object.entries(pages)) assert.equal(parseFuelPage(page), null, name);
};

Deno.test(
  'a table, row, heading or price the reader of the page would not see gives no table',
  () => {
    const pages: Record<string, string> = {
      'a second heading that is hidden': syntheticPage({
        heading: `<h5 hidden>Weekly Fuel Prices 25 / 09 / 2026</h5>`,
      }),
    };
    for (const mark of HIDDEN) {
      pages[`table ${mark}`] = syntheticPage().replace('<table', `<table ${mark}`);
      pages[`row ${mark}`] = syntheticPage().replace('<tr', `<tr ${mark}`);
      pages[`price ${mark}`] = withRow('UNL 95', 'UNL 95', `<span ${mark}>2,845,000</span>`);
      pages[`heading ${mark}`] = syntheticPage().replace('<h5 class', `<h5 ${mark} class`);
      pages[`div around ${mark}`] = syntheticPage({
        heading: `<div ${mark}><div></div>${HEADING}`,
        table: `${table()}</div>`,
      });
      pages[`left open before ${mark}`] = syntheticPage({ heading: `<div ${mark}>${HEADING}` });
    }
    for (const name of ['del', 's', 'strike']) {
      pages[`${name} price`] = withRow('UNL 95', 'UNL 95', `<${name}>2,845,000</${name}>`);
      pages[`${name} around the table`] = syntheticPage({ table: `<${name}>${table()}</${name}>` });
      pages[`${name} around the heading`] = syntheticPage({
        heading: `<${name}>${HEADING}</${name}>`,
      });
    }
    refused(pages);
  },
);

Deno.test('a second table with fuel rows anywhere on the page gives no table', () => {
  const caption = (text: string, of: string) => of.replace('>', `><caption>${text}</caption>`);
  refused({
    'two captioned tables': syntheticPage({
      table: `${caption('Current', table())}${caption('Last week', OLD)}`,
    }),
    'one before the heading': syntheticPage({ heading: `${OLD}${HEADING}` }),
    'a second, differently worded heading and table': syntheticPage({
      table: `${table()}<h5>Previous prices 18 / 09 / 2026</h5>${OLD}`,
    }),
    'one that names one grade': syntheticPage({ table: `${table()}${table([['diesel', '1']])}` }),
  });
});

Deno.test('two dated headings give no table, whatever stands between them', () => {
  const other = table([['Gas', '1']]);
  const second = (text: string) => syntheticPage({ table: `${table()}<h5>${text}</h5>${other}` });
  refused({
    'heading, table, heading, table': second('Weekly Fuel Prices 18 / 09 / 2026'),
    'worded otherwise after the start': second('Weekly Fuel Prices (old) 18 / 09 / 2026'),
    'its date in another form': second('Weekly Fuel Prices - September 18, 2026'),
    'a heading never closed': syntheticPage({
      heading: `<h5>Weekly Fuel Prices 18 / 09 / 2026<h5>x</h5>${HEADING}`,
    }),
  });
});

Deno.test('another date in the table gives no table', () => {
  const caption = (text: string) =>
    syntheticPage().replace(/<table[^>]*>/, `$&<caption>${text}</caption>`);
  const pages: Record<string, string> = {};
  for (const date of [
    '18/09/2026',
    '18 - 09 - 26',
    '2026-09-18',
    '18.09.2026',
    '18 September',
    'Sept. 18',
    '1st of May',
  ]) {
    pages[date] = caption(`Prices of ${date}`);
  }
  refused(pages);
});

Deno.test('text in a raw element is not the page', () => {
  const pages: Record<string, string> = {};
  for (const name of [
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
  ]) {
    pages[`the table in ${name}`] = syntheticPage({ table: `<${name}>${table()}</${name}>` });
  }
  pages['a nested template'] = syntheticPage({
    table: `<template><template></template>${table()}</template>`,
  });
  pages['plaintext'] = syntheticPage({ heading: `<plaintext>${HEADING}` });
  refused(pages);
});

Deno.test('a table inside the fuel table gives no table, with or without fuel rows', () => {
  refused({
    'no fuel rows': syntheticPage({ table: table([...ROWS, ['Gas', table([['a', 'b']])]]) }),
  });
});

// Each is written so that a reader who took it the other way would find the usual table.
Deno.test('HTML a browser would read otherwise gives no table', () => {
  const before = (text: string) => syntheticPage({ heading: `${text}${HEADING}` });
  refused({
    'an empty comment': before('<!--><p>seen</p><!-- -->'),
    'an empty comment of three dashes': before('<!---><p>seen</p><!-- -->'),
    'a comment closed with --!>': before('<!-- a --!><p>seen</p><!-- -->'),
    'quotes in unquoted values': before('<a title=x"y>a</a><a title=z"w>b</a>'),
    'apostrophes in unquoted values': before("<a href=/it's>a</a><a href=/he's>b</a>"),
    'quotes in attribute names': before('<a x"y>a</a><a z"w>b</a>'),
  });
});

// The second review round: a doubtful page gives no table. Each case below was once read as a price.
const wrap = (open: string, close: string) => syntheticPage({ table: `${open}${table()}${close}` });
const captioned = (text: string) => table().replace('>', `><caption>${text}</caption>`);
const columns = (row: (cells: readonly [string, string]) => string[]) => table(ROWS.map(row));

Deno.test('a row is one price and at most its unit, under a known header', () => {
  const headed = (price: string) =>
    syntheticPage({ table: table().replace('<th>Price</th>', price) });
  refused({
    'this week empty, last week filled': syntheticPage({
      table: columns(([label, price]) => [label, '', price]).replace(
        '<th>Price</th>',
        '<th>This week</th><th>Last week</th>',
      ),
    }),
    'an empty cell before the price': withRow('UNL 95', 'UNL 95', '', '2,845,000'),
    'an empty cell after the price': withRow('UNL 95', 'UNL 95', '2,845,000', ''),
    'two unit cells': withRow('UNL 95', 'UNL 95', '2,845,000', 'L.L.', 'L.L.'),
    'the unit alone': withRow('UNL 95', 'UNL 95', 'L.L.'),
    'an empty cell in another row': withRow('Gas (LPG)', 'Gas (LPG)', ''),
    'a row of another name': syntheticPage({ table: table([...ROWS, ['Last week', '1,000,000']]) }),
    'previous price': headed('<th>Previous price</th>'),
    'last price': headed('<th>Last price</th>'),
    'price change': headed('<th>Price change</th>'),
    'per 10 L': headed('<th>Price per 10 L</th>'),
    'a second header row': headed('<th>Price</th></tr><tr><th>Type</th><th>Price</th>'),
  });
});

Deno.test('any text between the heading and the table, or other words in it, give no table', () => {
  const pages: Record<string, string> = {
    'a dated paragraph': syntheticPage({
      table: `<p>Previous prices, 18 / 09 / 2026</p>${table()}`,
    }),
    'a titled div': syntheticPage({ table: `<div class="title">Last week</div>${table()}` }),
    'one character': syntheticPage({ table: `*${table()}` }),
    'a textarea': syntheticPage({ table: `<textarea>Last week</textarea>${table()}` }),
    'an image': syntheticPage({ table: `<img alt="Last week" src=x.png>${table()}` }),
  };
  for (const text of [
    'Prices of 18/09',
    'Prix du 18 septembre',
    '1er août',
    'Previous',
    'Last week',
    'Old prices',
    'Archive',
  ]) {
    pages[`caption ${text}`] = syntheticPage({ table: captioned(text) });
    pages[`cell ${text}`] = withRow('UNL 95', 'UNL 95', `2,845,000 ${text}`);
  }
  refused(pages);
});

Deno.test('text in the table outside a cell, or a number a tag extends, gives no table', () => {
  refused({
    'a figure before the cell': syntheticPage().replace('<td>2,845', '2,900,000 <td>2,845'),
    'a word between rows': syntheticPage().replace('<tbody>', '<tbody>old'),
    'a footnote before the price': withRow('UNL 95', 'UNL 95', '<sup>1</sup>2,845,000'),
    'a span before the price': withRow('UNL 95', 'UNL 95', '<span>1</span>2,845,000'),
    'a comment in the price': withRow('UNL 95', 'UNL 95', '1<!---->2,845,000'),
  });
});

const SAFE_STYLE =
  'color: #333; background-color:#FFFFFF; width:100%; text-align:center; padding:4px 8px; ' +
  'margin:0 auto; border:1px solid #ccc; border-collapse:collapse; font-family:Arial, sans-serif; ' +
  'font-weight:bold;';

Deno.test('a plain inline style around or in the table is read', () => {
  for (const page of [
    syntheticPage().replace('<table', `<table style="${SAFE_STYLE}"`),
    syntheticPage().replace('<td>UNL 95', `<td style='font-family:"Open Sans"'>UNL 95`),
    wrap(`<div style="${SAFE_STYLE}">`, '</div>'),
    syntheticPage({ heading: `<div style="display:none">menu</div>${HEADING}` }),
  ]) {
    assert.deepEqual(parseFuelPage(page), EXPECTED);
  }
});

Deno.test('any other inline style on, around or in what is read gives no table', () => {
  const pages: Record<string, string> = {};
  for (const style of [
    'text-decoration:line-through',
    'visibility:collapse',
    'opacity:0',
    'font-size:0',
    'height:0;overflow:hidden',
    'position:absolute;left:-9999px',
    'margin-left:-9999px',
    'margin:0 0 0 -999px',
    'margin-left:9999px',
    'padding:calc(1px - 999px)',
    'width:0',
    'width:1px',
    'color:transparent',
    'color:#000:x',
    'color:#fff',
    'color:white',
    'color:rgba(0,0,0,0)',
    'background-color:#000',
    'border:999px solid #000',
    'font-family:a;x',
    'display&#58;none',
    'dis\\70 lay:none',
    'dis/**/play:none',
    'color:#000/**/',
    'font-family:&quot;x&quot;',
    'font-family:a\\62',
  ]) {
    pages[`table ${style}`] = syntheticPage().replace('<table', `<table style="${style}"`);
    pages[`around ${style}`] = wrap(`<div style="${style}">`, '</div>');
    pages[`inside ${style}`] = withRow(
      'UNL 95',
      'UNL 95',
      `<span style="${style}">2,845,000</span>`,
    );
    pages[`heading ${style}`] = syntheticPage().replace('<h5 class', `<h5 style="${style}" class`);
  }
  pages['on the body, late'] = `${syntheticPage()}<body style="display:none">`;
  pages['on a col'] = syntheticPage().replace('<thead>', '<col style="width:100%"><thead>');
  pages['on a colgroup'] = syntheticPage().replace(
    '<thead>',
    '<colgroup style="visibility:collapse"></colgroup><thead>',
  );
  refused(pages);
});

Deno.test('an element that may not show its content gives no table', () => {
  const pages: Record<string, string> = {
    popover: wrap('<div popover>', '</div>'),
    bdo: withRow('UNL 95', 'UNL 95', '<bdo dir=rtl>2,845,000</bdo>'),
    input: withRow('UNL 95', 'UNL 95', '2,845,000 <input value="2,900,000">'),
    option: withRow('UNL 95', 'UNL 95', '<select><option>2,845,000</option></select>'),
  };
  for (const name of [
    'details',
    'dialog',
    'canvas',
    'video',
    'object',
    'select',
    'option',
    'svg',
  ]) {
    pages[name] = wrap(`<${name}>`, `</${name}>`);
  }
  refused(pages);
});

Deno.test('tags and scripts a browser would read otherwise give no table', () => {
  const around = (open: string, close: string) =>
    syntheticPage({
      heading: `${open}<table><tr><td>${close}${HEADING}`,
      table: `${table()}</td></tr></table>${close}`,
    });
  refused({
    'an ignored </div>': around('<div hidden>', '</div>'),
    'an ignored </del>': around('<del>', '</del>'),
    'an ignored </details>': around('<details>', '</details>'),
    'a double escaped script': syntheticPage({
      heading: `<script><!-- <script> </script>${HEADING}`,
      table: `${table()} --></script>`,
    }),
    'a style in an svg': syntheticPage({
      heading: `<svg><style><h5>Weekly Fuel Prices 01/10/2026</h5></style></svg>${HEADING}`,
    }),
    'a </body> a browser passes over': syntheticPage({ heading: `<ul></body>${HEADING}` }),
    'a heading in a cell': withRow('UNL 95', 'UNL 95', '<h6>2,845,000</h6>'),
    'an empty heading before the table': syntheticPage({ table: `<h6></h6>${table()}` }),
    'a CDATA section': `${syntheticPage()}<svg><![CDATA[ > ]]></svg>`,
  });
});

Deno.test('another fuel price or dated fuel title elsewhere on the page gives no table', () => {
  const before = (text: string) => syntheticPage({ heading: `${text}${HEADING}` });
  const after = (text: string) => syntheticPage({ table: `${table()}${text}` });
  refused({
    'a newer date in a paragraph': before('<p>Weekly Fuel Prices 02 / 10 / 2026</p>'),
    'a newer date in another heading': before('<h5>New Weekly Fuel Prices 02/10/2026</h5><p>x</p>'),
    'a table of Unleaded': before(table([['Unleaded 95', '2,900,000']])),
    'a price list in a div': after('<div>UNL 95 2,900,000</div>'),
    'a second fuel table never closed': `${syntheticPage()}<table><tr><td>Diesel</td>`,
  });
});

Deno.test('a deep page with end tags that match nothing is read in one pass', () => {
  for (const [open, close] of [
    ['<div>', '</p>'],
    ['<div>', '</div>'],
    ['<span><b>', '</span>'],
  ]) {
    const page = syntheticPage({ table: open!.repeat(150_000) + close!.repeat(150_000) });
    const started = performance.now();
    parseFuelPage(page);
    assert.ok(performance.now() - started < 3000, open);
  }
});

// The third review: nothing in a cell is dropped, and the rest of the page is judged by the shape of its figures.
Deno.test('a cell outside a row gives no table', () => {
  const head = '<thead><tr><th>Type</th><th>Price</th></tr></thead>';
  const headed = (text: string) => syntheticPage({ table: table().replace(head, text) });
  refused({
    'before the first row': syntheticPage({
      table: table().replace('<thead><tr>', '<thead><th>CANCELLED</th><tr>'),
    }),
    'directly in the table': headed(`<td>Old prices</td>${head}`),
    'a header without a row': headed('<thead><th>Type</th><th>OLD price</th></thead>'),
    'after the end of a row': headed(head.replace('</tr>', '</tr><td>Old</td>')),
    'after a section that ends its row': headed('<thead><tr></thead><th>Old</th>'),
    'an empty cell outside a row': headed(`<td></td>${head}`),
  });
});

Deno.test('a figure of the size of a price elsewhere on the page gives no table', () => {
  const after = (text: string) => syntheticPage({ table: `${table()}${text}` });
  const before = (text: string) => syntheticPage({ heading: `${text}${HEADING}` });
  const pages: Record<string, string> = {
    'a table of other names': after(table([['Super 95', '2,945,000']])),
    'a price before its name': after('<p>2,945,000 L.L. for UNL 95</p>'),
    'a textarea': before('<textarea>2,945,000</textarea>'),
    'an xmp': before('<xmp>2,945,000</xmp>'),
  };
  for (const figure of [
    '2,945,000',
    '2.945.000',
    '2 945 000',
    '2\u00a0945\u00a0000',
    '2\u202f945\u202f000',
    '2, 945, 000',
    '2945000',
    '12945000',
    '2&nbsp;945&nbsp;000',
    '2&nbsp945&nbsp000',
    '2&#44;945&#x2c;000',
    '2&#44 945&#44 000',
    '2&comma;945&comma;000',
    '&#50;945000',
    '2,9<!---->45,000',
    '<span>2</span>,945,000',
    '2,9&#173;45,000',
    '2,9\u200b45,000',
  ]) {
    pages[`after ${figure}`] = after(`<p>Now ${figure}</p>`);
    pages[`before ${figure}`] = before(`<p>Now ${figure}</p>`);
  }
  for (const entity of ['&unknown;', '&sbquo;', '&#130;', '&#99999999;']) {
    pages[`an entity not decoded ${entity}`] = after(`<p>2${entity}945</p>`);
  }
  refused(pages);
});

Deno.test('smaller figures, dates and common entities elsewhere are let be', () => {
  const page = syntheticPage({
    table: `${table()}<p>&copy; 2026 &amp; R&D&nbsp;&ndash; 945,000 km, 25.09.2026, 1&#44;000</p>`,
  });
  assert.deepEqual(parseFuelPage(page), EXPECTED);
});

Deno.test('a fuel price title with a figure nearby anywhere else gives no table', () => {
  const before = (text: string) => syntheticPage({ heading: `<p>${text}</p>${HEADING}` });
  refused({
    'a month named': before('<b>Weekly Fuel Prices - October 2, 2026</b>'),
    'one price': before('Weekly fuel price as of 2 October'),
    'parted by tags': before('Weekly <b>Fuel</b> Prices: <i>new</i> from 02/10'),
    'spelled with entities': before('Weekly&#32;Fuel&#32;Prices 02/10/2026'),
  });
});

Deno.test('a shadow root gives no table', () => {
  const pages: Record<string, string> = {};
  for (const name of ['shadowrootmode', 'SHADOWROOTMODE', 'shadowroot']) {
    pages[name] = syntheticPage({
      heading: `<div><template ${name}="open"><p>new</p></template>${HEADING}`,
      table: `${table()}</div>`,
    });
  }
  refused(pages);
});

Deno.test('a colour or ground attribute on, around or in what is read gives no table', () => {
  const pages: Record<string, string> = {};
  for (const mark of ['bgcolor=black', 'text=white', 'background=x.png']) {
    pages[`table ${mark}`] = syntheticPage().replace('<table', `<table ${mark}`);
    pages[`cell ${mark}`] = syntheticPage().replace('<td>', `<td ${mark}>`);
    pages[`row ${mark}`] = syntheticPage().replace('<tr', `<tr ${mark}`);
    pages[`heading ${mark}`] = syntheticPage().replace('<h5 class', `<h5 ${mark} class`);
    pages[`in the heading ${mark}`] = syntheticPage({
      heading: HEADING.replace('<span>', `<span ${mark}>`),
    });
    pages[`around ${mark}`] = wrap(`<div ${mark}>`, '</div>');
    pages[`body ${mark}`] = syntheticPage().replace('<body>', `<body ${mark}>`);
    pages[`a late body ${mark}`] = `${syntheticPage()}<body ${mark}>`;
  }
  refused(pages);
});

Deno.test('a self-closed tag in svg or math closes itself', () => {
  const before = (text: string) => syntheticPage({ heading: `${text}${HEADING}` });
  for (const text of [
    '<nav><a href=#><svg viewBox="0 0 1 1"><path d="M0"/></svg></a></nav>',
    '<svg><g><path d=M0 /><circle r="1"/></g></svg><svg/>',
    '<math><mspace/></math>',
    '<svg><style/></svg>',
  ]) {
    assert.deepEqual(parseFuelPage(before(text)), EXPECTED, text);
  }
  refused({
    'a slash that ends a value': before('<svg><g data-x=a/></svg>'),
    'HTML that leaves the svg': before('<svg><div hidden/></svg>'),
    'an end tag that leaves the svg': before('<svg></p><g/></svg>'),
    'HTML inside the svg': before('<svg><foreignObject><i/></foreignObject></svg>'),
    'a self-closed hidden div outside': before('<div hidden/>'),
  });
});

Deno.test('a rowspan, or a <font> that leaves an svg, gives no table', () => {
  refused({
    'a price spanning rows': syntheticPage({
      table: table().replace('<td', '<td rowspan="3"'),
    }),
    'font with a colour in svg': syntheticPage({
      heading: `<svg><font color=red><section hidden/></font></svg>${HEADING}`,
    }),
  });
});

// A newer table, hidden from this reader by HTML it would read otherwise than a browser does.
const NEWER = `${HEADING.replace('25 / 09', '02 / 10')}${table([['UNL 95', '2,945,000']])}`;

Deno.test('only HTML whitespace ends a raw element', () => {
  const pages: Record<string, string> = {};
  for (const [name, space] of Object.entries({
    'a hard space': '\u00a0',
    'a vertical tab': '\v',
  })) {
    pages[name] = syntheticPage({
      heading: `<script></script${space}>${HEADING}`,
      table: `${table()}<style></script>${NEWER}</style>`,
    });
  }
  refused(pages);
});

Deno.test('an end tag of the other foreign root gives no table', () => {
  refused({
    'math in svg': syntheticPage({
      heading: `<svg></math><style>${NEWER}<div hidden></style></svg></math>${HEADING}`,
      table: `${table()}</div>`,
    }),
    'svg in math': syntheticPage({
      heading: `<math></svg><style>${NEWER}<div hidden></style></math></svg>${HEADING}`,
      table: `${table()}</div>`,
    }),
  });
});

Deno.test('a template ends where a browser ends it, not at a quoted or commented end tag', () => {
  const inert = (mark: string) =>
    syntheticPage({ heading: `<template>${mark}${HEADING}`, table: `${table()}</template>` });
  refused({
    'an end tag in a comment': inert('<!-- </template> -->'),
    'an end tag in an attribute': inert('<a title="</template>"></a>'),
    'an end tag in a script': inert('<script>"</template>"</script>'),
  });
  assert.deepEqual(
    parseFuelPage(
      syntheticPage({ heading: `<template><!-- </template> --></template>${HEADING}` }),
    ),
    EXPECTED,
  );
});

Deno.test('a misplaced end tag under a hidden element gives no table', () => {
  refused({
    'a span across cells': syntheticPage({
      heading: `<div hidden><span><table><tr><td></span></div>${HEADING}`,
      table: `${table()}</td></tr></table></div>`,
    }),
    'a div across a marquee': syntheticPage({
      heading: `<section hidden><div><marquee></div></section>${HEADING}`,
      table: `${table()}</marquee></section>`,
    }),
  });
});

Deno.test(
  'a frameset, an unclosed soft hyphen or a figure parted by middle dots gives no table',
  () => {
    const after = (text: string) => syntheticPage({ table: `${table()}<p>${text}</p>` });
    refused({
      'a frameset': syntheticPage({ heading: `<frameset></frameset>${HEADING}` }),
      'a soft hyphen without its semicolon': after('2,9&shy45,000'),
      'middle dots': after('2&middot;945&middot;000'),
    });
  },
);

Deno.test('a misplaced end tag under an element whose content is not shown gives no table', () => {
  const pages: Record<string, string> = {};
  for (const name of ['audio', 'datalist', 'meter', 'progress', 'rp']) {
    pages[`a span across ${name}`] = syntheticPage({
      heading: `<span><div><${name}></span>${HEADING}`,
      table: `${table()}</${name}></div>`,
    });
    pages[`a ${name} across a marquee`] = syntheticPage({
      heading: `<div><${name}><marquee></div>${HEADING}`,
      table: `${table()}</marquee></${name}>`,
    });
  }
  pages['a white font carried over'] = syntheticPage({
    heading: `<p><font color="white"></p>${HEADING}`,
  });
  pages['a middle dot without its semicolon'] = syntheticPage({
    table: `${table()}<p>2&middot945&middot000</p>`,
  });
  refused(pages);
});

const layoutRows = (first: string) =>
  layoutPage({
    table: layoutTable([first, ...LAYOUT_ROWS.slice(1).map((row) => layoutRow(row))].join('\n')),
  });
const FIRST = LAYOUT_ROWS[0] ?? [];
const filtered = (filter: string) => layoutPage({ filter });
/** The filter with one of its pieces written otherwise. */
const changed = (from: string, to: string) => {
  assert.ok(FILTER.includes(from), from);
  return filtered(FILTER.replace(from, to));
};

Deno.test('reads the layout of the real page: its date filter, then five cells a row', () => {
  assert.deepEqual(parseFuelPage(layoutPage()), EXPECTED);
});

Deno.test('a signed change beside the price is let be and never read', () => {
  for (const change of ['+11,000', '- 9,000 L.L.', '−11,000', '0']) {
    const page = layoutRows(layoutRow(FIRST, { change: `<span>${change}</span>` }));
    assert.deepEqual(parseFuelPage(page), EXPECTED, change);
  }
});

Deno.test('the price comes only from the second cell, and each other cell is a known one', () => {
  refused({
    'no price in the second cell': layoutRows(
      layoutRow(['tr95Octane', 'UNL 95', ''], { change: '+2,845' }),
    ),
    'an unsigned change': layoutRows(layoutRow(FIRST, { change: '11,000' })),
    'a price as the change': layoutRows(layoutRow(FIRST, { change: '+2,834,000' })),
    'words as the change': layoutRows(layoutRow(FIRST, { change: 'last week' })),
    'a picture as the change': layoutRows(layoutRow(FIRST, { change: '<img src="x.png">' })),
    'a figure as an arrow': layoutRows(layoutRow(FIRST, { arrow: '2,834' })),
    'a glyph as an arrow': layoutRows(layoutRow(FIRST, { arrow: '►' })),
    'a picture as an arrow': layoutRows(layoutRow(FIRST, { arrow: '<img src="x.png">' })),
    'a picture in the price cell': layoutRows(
      layoutRow(['tr95Octane', 'UNL 95', '<img src="old.png">2,845,000']),
    ),
    'a sixth cell': layoutRows(layoutRow(FIRST).replace('</tr>', '<td></td></tr>')),
    'a picture between rows': layoutRows(`<img src="new.png">${layoutRow(FIRST)}`),
    'a second empty row': layoutRows(`<tr><td colspan="5"></td></tr>${layoutRow(FIRST)}`),
  });
});

Deno.test('the date filter holds its own words, days and one month, and nothing else', () => {
  refused({
    'another label': changed('>Filter<', '>Previous prices<'),
    'a dated label': changed('>Filter<', '>Filter 02/10/2026<'),
    'a date in the month cell': changed('class>September 2026<', 'class>25 September 2026<'),
    'words in the month cell': changed('class>September 2026<', 'class>Old list<'),
    'another caption': changed('>Calendar<', '>Last week<'),
    'another header': changed('scope="col">M<', 'scope="col">Old<'),
    'a figure as a day': changed('href="#">1<', 'href="#">945<'),
    'a price as a day': changed('href="#">1<', 'href="#">2,845,000<'),
    'a fuel as a link': changed('href="#">1<', 'href="#">Diesel<'),
    'a date as a link': changed('href="#">1<', 'href="#">25/12<'),
    'a date in spans': changed('>Filter<', '><span>25</span>/<span>12</span><'),
    'other digits': changed('href="#">1<', 'href="#">٢٥<'),
    'text in a cell': changed('<td class="rcOtherMonth" title="day">', '<td>25'),
    'text beside the input': changed('<span class><input', '<span class>Old<input'),
    'text in a div': changed('<div id="c">', '<div id="c">Old'),
    'a paragraph in it': changed('<label class>', '<p></p><label class>'),
    'a picture in it': changed('<label class>', '<img src="old.png"><label class>'),
    'a select': changed('<label class>', '<select></select><label class>'),
    'a heading': changed('<label class>', '<h5></h5><label class>'),
    'a button': changed('type="hidden" name="a"', 'type="submit" name="a"'),
    'an input of no type': changed('type="hidden" name="a"', 'name="a"'),
    'an input that shows a value': changed('type="text"', 'type="text" value="02/10/2026"'),
    'a link in a link': changed('href="#">1</a>', 'href="#"><a>1</a></a>'),
    'a cell in a cell': changed('href="#">1</a></td>', 'href="#">1</a><td></td></td>'),
    'a row outside a section': changed('<thead><tr><td class>', '<tr><td class>'),
    'end tags out of order': changed('</label>', '</div></label>'),
    'never closed': filtered(FILTER.replace(/<\/div>$/, '')),
  });
});

Deno.test('only the filter, once and first, stands between the heading and the price table', () => {
  refused({
    'a paragraph after it': filtered(`${FILTER}<p>Previous prices</p>`),
    'bare text after it': filtered(`${FILTER}old`),
    'a second filter': filtered(`${FILTER}${FILTER}`),
    'the filter after a text': filtered(`old${FILTER}`),
    'a titled div before it': filtered(`<div class="title">Last week</div>${FILTER}`),
    'an empty div before it': filtered(`<div></div>${FILTER}`),
    'a hidden div left open over the table': filtered(`<div hidden>${FILTER}`),
    'the table inside the filter': layoutPage({
      filter: FILTER.replace('<label class>Filter</label>', `$&<div>${layoutTable()}</div>`),
      table: '',
    }),
    'the table before the heading': layoutPage({
      heading: `${layoutTable()}${LAYOUT_HEADING}`,
      table: '',
    }),
  });
});

Deno.test('the layout of the real page is judged by the same hostile rules', () => {
  refused({
    'a hidden form': layoutPage().replace('<form', '<form hidden'),
    'another height above it': layoutPage().replace('height:100%', 'height:0'),
    'a hidden price table': layoutPage().replace('class="pricesTable', 'hidden class="pricesTable'),
    'two dated headings': layoutPage({ heading: `${LAYOUT_HEADING}${LAYOUT_HEADING}` }),
    'a second fuel table': layoutPage({ table: `${layoutTable()}${layoutTable()}` }),
    'a price after it all': `${layoutPage()}<p>2,945,000</p>`,
  });
});

Deno.test('a 2 MB filter or style is read in one pass', () => {
  for (const [name, page] of Object.entries({
    divs: filtered(`<div>${'<div>'.repeat(200_000)}${'</div>'.repeat(200_000)}</div>`),
    style: layoutPage().replace('height:100%', `height:100%${' '.repeat(2_000_000)}x`),
    days: changed('href="#">1<', `href="#">${'1'.repeat(2_000_000)}<`),
  })) {
    const started = performance.now();
    parseFuelPage(page);
    assert.ok(performance.now() - started < 3000, name);
  }
});

// Round 1 of the review: each allowed text alone, and together another date or figure.
Deno.test('the filter is the calendar as a whole, not any of its words in any order', () => {
  const only = (body: string) =>
    filtered(`<div><table><tbody><tr>${body}</tr></tbody></table></div>`);
  refused({
    'a date alone': only('<td><a>02</a></td><td>October 2026</td>'),
    'a date over two cells': only('<th>25</th><td>October 2026</td>'),
    'no calendar at all': filtered('<div></div>'),
    'a figure cut by comments': changed('href="#">1<', 'href="#">2<!-- -->8<!-- -->45<'),
    'two links in a cell': changed('href="#">1</a>', 'href="#">1</a><a href="#">2</a>'),
    'two months in a cell': changed(
      'class>September 2026<',
      'class>September 2026<!-- -->October 2026<',
    ),
    'another month over the days': changed('>September 2026</span>', '>October 2026</span>'),
    'a day too many': changed('href="#">7</a></td>', 'href="#">7</a></td><td><a>8</a></td>'),
    'a day that no month has': changed('href="#">1<', 'href="#">32<'),
    'a week that no year has': changed('scope="row">36<', 'scope="row">54<'),
  });
});

// Round 2 of the review: the right texts in the wrong places, or days that are no month, still made other dates.
Deno.test('each text of the filter stands in its own place, and the days are the month', () => {
  const days = [...FILTER.matchAll(/href="#">([0-9]+)</g)].map((match) => match[1]);
  const retold = (values: number[]) => {
    let at = 0;
    return filtered(
      FILTER.replace(/(href="#">)([0-9]+)</g, (_, open, day) => `${open}${values[at++] ?? day}<`),
    );
  };
  assert.equal(days.length, 42);
  assert.deepEqual(parseFuelPage(retold([])), EXPECTED);
  refused({
    'days that spell a date': retold([2, 10, 20, 26, 1, 1, 1]),
    'days of another month': changed('>31</a>', '>30</a>'),
    'a week number out of turn': changed('scope="row">37<', 'scope="row">10<'),
    'text in a row': changed('<tbody><tr class>', '<tbody><tr>2</tr><tr class>'),
    'a head after the body': changed(
      '</tbody></table></td></tr></tbody>',
      '</tbody><thead></thead></table></td></tr></tbody>',
    ),
    'a day outside its link': changed('<a href="#">31</a>', '31'),
    'a day in a span': changed('<a href="#">31</a>', '<span>31</span>'),
    'a month in a span': changed('class>September 2026<', 'class><span>September 2026</span><'),
    'a merged cell': changed('<td class="rcOtherMonth"', '<td rowspan="6" class="rcOtherMonth"'),
    'a date as a placeholder': changed('type="text"', 'type="text" placeholder="02 / 10 / 2026"'),
  });
  assert.deepEqual(
    parseFuelPage(changed('type="text"', 'type="text" PlaceHolder="Select date"')),
    EXPECTED,
  );
});

// The check of that fix: week numbering at a year's end, and texts or fields it still took.
Deno.test('the weeks of a year end are read under either numbering', () => {
  // December 2026 from Monday 30 November, with the new year's week numbered 1 or, counted from 1 January, 2.
  for (const last of [1, 2]) {
    let at = 0;
    let row = 0;
    const filter = FILTER.replaceAll('September 2026', 'December 2026')
      .replace(/(href="#">)[0-9]+</g, (_, open) => {
        return `${open}${new Date(Date.UTC(2026, 10, 30 + at++)).getUTCDate()}<`;
      })
      .replace(
        /(scope="row">)[0-9]+</g,
        (_, open) => `${open}${[49, 50, 51, 52, 53, last][row++]}<`,
      );
    assert.deepEqual(parseFuelPage(filtered(filter)), EXPECTED, `week ${last}`);
  }
});

Deno.test('no text of the filter passes for a tag, and only its own field shows', () => {
  refused({
    'a day written as tags': changed('href="#">31<', 'href="#"><<!-- -->a>31<<!-- -->/a><'),
    'a field after the calendar': changed('type="hidden" name="a"', 'type="text" name="a"'),
    'circled digits in the placeholder': changed('type="text"', 'type="text" placeholder="② / ⑩"'),
  });
});

// The PC manager's run on the real page: its last arrow reads "<<", and a chart below has two more date filters.
Deno.test(
  'the last arrow is read either way, and whole calendars below the prices are not figures',
  () => {
    assert.ok(FILTER.includes('>&lt;&lt;</a></td></tr></tbody>'));
    assert.ok(LATER.includes('From') && LATER.includes('<table id="o"'));
    assert.deepEqual(parseFuelPage(layoutPage()), EXPECTED);
    const right = changed('>&lt;&lt;</a></td></tr></tbody>', '>&gt;&gt;</a></td></tr></tbody>');
    assert.deepEqual(parseFuelPage(right), EXPECTED);
  },
);

Deno.test('a table that only looks like a calendar below the prices is read for figures', () => {
  const below = (later: string) => layoutPage({ later });
  const days = (values: number[]) => {
    let at = 0;
    return LATER.replace(
      /(href="#">)([0-9]+)</g,
      (_, open, day) => `${open}${values[at++] ?? day}<`,
    );
  };
  refused({
    'days that spell a figure': below(days([2, 8, 4, 5, 0, 0, 0])),
    'days out of turn': below(days([2, 28, 4])),
    'a price in a day': below(LATER.replace('href="#">1<', 'href="#">2,945,000<')),
    'a figure in a cell': below(LATER.replace('class>September 2026<', 'class>2945000<')),
    'another caption': below(LATER.replaceAll('>Calendar<', '>Prices<')),
    'a figure after them': below(`${LATER}<p>2,945,000</p>`),
    'a figure cut by a calendar cell': below(`<table><tr><td>2,9</td><td>45,000</td></tr></table>`),
  });
});

Deno.test('many calendars, or what starts like one, are read in one pass', () => {
  const start = '<table><caption><span>Calendar</span></caption>';
  for (const [name, later] of Object.entries({
    starts: start.repeat(40_000),
    calendars: LATER.repeat(150),
    comments: `${start}${'<!---->'.repeat(280_000)}`,
  })) {
    const started = performance.now();
    parseFuelPage(layoutPage({ later }));
    assert.ok(performance.now() - started < 3000, name);
  }
});

// Review of that change: nested starts read the same long text again, and a left-out calendar parted its two sides.
Deno.test('a left-out calendar parts nothing, and nested ones are read once', () => {
  const calendar = FILTER.slice(
    FILTER.indexOf('<table id="o"'),
    FILTER.lastIndexOf('<input type="hidden" name="a"'),
  ).trim();
  refused({
    'a figure around a calendar': layoutPage({ later: `<p>2,9${calendar}45,000</p>` }),
    'a title around a calendar': layoutPage({
      later: `<div>Weekly Fuel Prices ${calendar}02 / 10 / 2026</div>`,
    }),
  });
  const start = '<table><caption><span>Calendar';
  const later = `${start.repeat(200)}${'a '.repeat(950_000)}${'</table>'.repeat(200)}`;
  const started = performance.now();
  parseFuelPage(layoutPage({ later }));
  assert.ok(performance.now() - started < 3000);
});
