// How the public pages read the published texts and turn them into HTML (design 01 §7.1, 08 §20.8): the
// extraction from the migrations must take the latest text, skip what is commented out, and stop the build for a
// publication it cannot read; the Markdown reading is the app's (markdown-lite), so a page shows what the app shows.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PAGES, parsePublished, renderIndex, renderPage } from './build.ts';

const WWW = join(import.meta.dirname, '../../www');

const call = (kind: string, version: string, title: string, body: string) =>
  `perform private.publish_legal_document(null, '${kind}', '${version}', '${title}', $legal$${body}$legal$, v_reason);`;

describe('reading the published texts out of the migrations', () => {
  it('takes the later version of a kind, across migrations', () => {
    const texts = parsePublished([
      call('charter', 'charter@v1', 'Charter', 'old words'),
      call('charter', 'charter@v2', 'Charter', 'new words') +
        call('privacy_notice', 'privacy@v1', 'P', 'p'),
    ]);
    expect(texts.get('charter')).toMatchObject({ version: 'charter@v2', bodyMd: 'new words' });
    expect(texts.get('privacy_notice')?.bodyMd).toBe('p');
  });

  it('ignores a call that is commented out, in either comment form', () => {
    const texts = parsePublished([
      call('charter', 'charter@v1', 'Charter', 'real'),
      `-- ${call('charter', 'charter@v2', 'Charter', 'DRAFT')}\n/* ${call('charter', 'charter@v3', 'Charter', 'DRAFT')} */`,
    ]);
    expect(texts.get('charter')).toMatchObject({ version: 'charter@v1', bodyMd: 'real' });
  });

  it("reads a title with SQL's doubled apostrophe", () => {
    const texts = parsePublished([call('charter', 'charter@v1', "Members'' charter", 'x')]);
    expect(texts.get('charter')?.title).toBe("Members' charter");
  });

  it('keeps a comment marker that sits inside a body', () => {
    const texts = parsePublished([call('charter', 'charter@v1', 'C', 'a -- b /* c */ d')]);
    expect(texts.get('charter')?.bodyMd).toBe('a -- b /* c */ d');
  });

  it('stops the build for a publication in a form it cannot read', () => {
    expect(() =>
      parsePublished([
        "perform private.publish_legal_document(null, 'charter', 'charter@v2', 'C', $body$text$body$, v_reason);",
      ]),
    ).toThrow(/could be read/u);
  });

  it('reads a first argument with parentheses, and a line comment that mentions a block comment', () => {
    const texts = parsePublished([
      `-- see app/*\nperform private.publish_legal_document((select auth.uid()), 'charter', 'charter@v1', 'C', $legal$x$legal$, v_reason);\n-- end */`,
    ]);
    expect(texts.get('charter')?.bodyMd).toBe('x');
  });

  it('does not count the admin function, which passes variables', () => {
    expect(() =>
      parsePublished([
        'v_document := private.publish_legal_document(v_actor, p_kind, p_version, p_title, p_body_md, p_reason);',
      ]),
    ).not.toThrow();
  });
});

describe('how a text becomes a page', () => {
  const levels = (html: string) => [...html.matchAll(/<h([1-6])>/gu)].map((m) => Number(m[1]));

  it('never skips a heading level, whatever level the text starts at', () => {
    for (const body of ['## A\n\ntext\n\n## B', '# A\n\n## B\n\n### C', '### A\n\n### B']) {
      const found = levels(renderPage({ title: 'T', bodyMd: body }));
      expect(found[0]).toBe(1);
      expect(found[1]).toBe(2);
      found.slice(1).forEach((level, i) => {
        expect(level - (found[i] ?? 0)).toBeLessThanOrEqual(1);
      });
    }
  });

  it('shows the committed pages with a section level that the style sheet styles', () => {
    for (const page of PAGES) {
      expect(levels(readFileSync(join(WWW, page.path), 'utf8'))).toContain(2);
    }
  });

  it('reads Markdown as the app does: a rejected or image link stays whole, bold ends at the next **', () => {
    const html = renderPage({
      title: 'T',
      bodyMd: '**a*b** ![i](https://a.example/x.png) [y](**z**) [m](http://a.example) **  **',
    });
    expect(html).toContain('<strong>a*b</strong>');
    expect(html).toContain('![i](https://a.example/x.png)');
    expect(html).not.toContain('<a ');
    expect(html).toContain('[y](**z**)');
    expect(html).toContain('[m](http://a.example)');
    expect(html).toContain('**  **');
  });

  it('titles every page with its own name and the product, once', () => {
    expect(renderIndex()).toContain('<title>CoUSJ</title>');
    expect(renderPage({ title: 'Charter', bodyMd: 'x' })).toContain(
      '<title>Charter · CoUSJ</title>',
    );
  });
});
