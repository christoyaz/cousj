// The readable summary of export-my-data (08 §20.10: "a JSON file plus a readable HTML summary"; B43 part c):
// a static page with no script, every value escaped, one table per section of the export. Fictitious data.
import assert from 'node:assert/strict';
import { summaryHtml } from './summary.ts';

const data = {
  format: 'cousj-export/1',
  generated_at: '2026-12-15T18:30:00+00:00',
  account: { first_name: 'Maya', last_name: '<script>alert(1)</script>', email: 'maya@usj.test' },
  consents: [
    { purpose: 'charter', action: 'grant', at: '2026-12-01T08:00:00+00:00' },
    { purpose: 'notifications', action: 'withdraw', at: '2026-12-02T08:00:00+00:00' },
  ],
  trips: [
    { trip_id: 't1', notes: 'Meet at "the gate" & wait', stops: [{ seq: 0, kind: 'origin' }] },
  ],
  bookings: [],
};

Deno.test('the summary escapes every value and runs no script', () => {
  const html = summaryHtml(data);
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(!/<script/i.test(html), 'no script element, even from a value');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('Meet at &quot;the gate&quot; &amp; wait'));
  assert.match(
    html,
    /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">/,
  );
});

Deno.test('the summary has a section per part of the export, with its rows', () => {
  const html = summaryHtml(data);
  for (const heading of ['Account', 'Consents', 'Trips', 'Bookings']) {
    assert.ok(html.includes(`<h2>${heading}</h2>`), heading);
  }
  assert.equal(
    html.match(/<tr>/g)?.length,
    3 + 3 + 2,
    'account rows, consents with a header, trips with a header',
  );
  assert.ok(html.includes('<p>None.</p>'), 'an empty section says so');
  assert.ok(html.includes('maya@usj.test'));
  assert.ok(
    html.includes('[{&quot;seq&quot;:0,&quot;kind&quot;:&quot;origin&quot;}]'),
    'a nested value as JSON',
  );
});

Deno.test(
  'the summary escapes keys and headings, quotes included, and shows every list item',
  () => {
    const html = summaryHtml({
      "k<b>'ey": { "<i>a'b": '1' },
      rows: [{ '<u>x"': 1 }, { y: 2 }],
      tags: ['one', 'two', 3],
      version: 7,
      first_name: { constructor: 'C' },
    });
    assert.ok(!/<[biu]>/.test(html), 'no markup from a key');
    assert.ok(html.includes('<h2>K&lt;b&gt;&#39;ey</h2>'), 'a heading is escaped');
    assert.ok(html.includes('<th>&lt;i&gt;a&#39;b</th>'), 'an object key is escaped');
    assert.ok(html.includes('<th>&lt;u&gt;x&quot;</th><th>y</th>'), 'columns from every row');
    assert.ok(
      html.includes('<td>1</td><td></td>') && html.includes('<td></td><td>2</td>'),
      'a missing key is empty',
    );
    assert.ok(
      html.includes('<li>one</li><li>two</li><li>3</li>'),
      'a list of scalars is not dropped',
    );
    assert.ok(html.includes('<h2>Version</h2><p>7</p>'), 'a scalar section');
    assert.ok(html.includes('<h2>First name</h2>'), 'underscores become spaces');
  },
);

Deno.test('a row does not show an inherited property as a value', () => {
  const html = summaryHtml({ l: [{ constructor: 'C' }, { b: 1 }] });
  assert.ok(!html.includes('native code'));
});

Deno.test('the summary escapes a scalar section and a mixed list, and shows every item', () => {
  const html = summaryHtml({ s: '<b>x', l: ['<b>y'], m: [{ a: 1 }, 'z'], n: null });
  assert.ok(!html.includes('<b>'), 'no markup from a value');
  assert.ok(html.includes('<h2>S</h2><p>&lt;b&gt;x</p>'));
  assert.ok(html.includes('<li>&lt;b&gt;y</li>'));
  assert.ok(html.includes('<li>{&quot;a&quot;:1}</li><li>z</li>'), 'a mixed list loses no item');
  assert.ok(html.includes('<h2>N</h2><p></p>'), 'null is empty, not the word null');
});
