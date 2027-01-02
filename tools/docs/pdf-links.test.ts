import { describe, expect, it } from 'vitest';
import { headingSlug, linkSources } from './pdf-links.ts';

const SHA = '0'.repeat(40);
const WEB = `https://github.com/christoyaz/cousj/blob/${SHA}`;

/** The rewritten text of `docs/td/01-a.md`, in a document that also holds `docs/td/02-b.md`. */
function linked(first: string, second = '# Second\n\n## 2.1 The gates\n'): string {
  const files = new Map([
    ['docs/td/01-a.md', first],
    ['docs/td/02-b.md', second],
  ]);
  return linkSources(files, SHA).files.get('docs/td/01-a.md') ?? '';
}

describe('docs:pdf links', () => {
  it('names a heading as GitHub does, since the links are written for GitHub', () => {
    expect(headingSlug('9.4 Gates: `docs:check` and [the RCM](../rcm.yaml)')).toBe(
      '94-gates-docscheck-and-the-rcm',
    );
    expect(headingSlug('« Synthèse » — **L’essentiel**')).toBe('-synthèse---lessentiel');
    expect(headingSlug('The `app_settings` rows')).toBe('the-app_settings-rows');
  });

  it('gives each heading an anchor that no other file of the document can take', () => {
    const out = linked('# Title\n\n## Gates\n\n## Gates\n');
    expect(out).toContain('# Title {#docs-td-01-a--title}');
    expect(out).toContain('## Gates {#docs-td-01-a--gates}');
    expect(out).toContain('## Gates {#docs-td-01-a--gates-1}');
  });

  it('never gives two headings one anchor', () => {
    const out = linked('## x\n\n## x-1\n\n## x\n');
    expect(out).toContain('## x {#docs-td-01-a--x-2}');
  });

  it('turns a link to another file of the same PDF into an anchor', () => {
    const out = linked('# A\n\n[b](02-b.md) and [gates](./02-b.md#21-the-gates), [me](#a).\n');
    expect(out).toContain('[b](#docs-td-02-b--second)');
    expect(out).toContain('[gates](#docs-td-02-b--21-the-gates)');
    expect(out).toContain('[me](#docs-td-01-a--a)');
  });

  it('points any other file at the repository on the web, at the built commit', () => {
    const out = linked('# A\n\n[r](../rcm.yaml) [d](../design/) [h](../ig/01.md#step-2 "IG")\n');
    expect(out).toContain(`[r](${WEB}/docs/rcm.yaml)`);
    expect(out).toContain(`[d](${WEB}/docs/design)`);
    expect(out).toContain(`[h](${WEB}/docs/ig/01.md#step-2 "IG")`);
  });

  it('rewrites a reference definition too', () => {
    expect(linked('# A\n\n[b]: 02-b.md\n')).toContain('[b]: #docs-td-02-b--second');
  });

  it('leaves web and mail links, pictures and code as they are', () => {
    const text = [
      '# A',
      '',
      '[w](https://example.test/x.md) [m](mailto:a@example.test) ![p](img/p.png)',
      '`[c](02-b.md)` and [`code` text](02-b.md)',
      '',
      '```markdown',
      '## Not a heading',
      '[c](02-b.md)',
      '```',
      '',
    ].join('\n');
    const out = linked(text);
    expect(out).toContain(
      '[w](https://example.test/x.md) [m](mailto:a@example.test) ![p](img/p.png)',
    );
    expect(out).toContain('`[c](02-b.md)` and [`code` text](#docs-td-02-b--second)');
    expect(out).toContain('```markdown\n## Not a heading\n[c](02-b.md)\n```');
  });

  it('anchors a file that has no heading, and keeps an anchor a heading already has', () => {
    expect(linked('# A\n\n[b](02-b.md)\n', 'Only text.\n')).toContain('[b](#docs-td-02-b)');
    const files = new Map([['docs/td/02-b.md', 'Only text.\n']]);
    expect(linkSources(files, SHA).files.get('docs/td/02-b.md')).toBe(
      '[]{#docs-td-02-b}\n\nOnly text.\n',
    );
    expect(linked('## Own {#kept}\n')).toContain('## Own {#kept}\n');
  });

  it('reports an anchor or a file that is not there, and still links the closest place', () => {
    const files = new Map([
      ['docs/td/01-a.md', '# A\n\n[x](02-b.md#gone) [y](../nowhere.md)\n'],
      ['docs/td/02-b.md', '# B\n'],
    ]);
    const result = linkSources(files, SHA, (path) => path !== 'docs/nowhere.md');
    expect(result.files.get('docs/td/01-a.md')).toContain('[x](#docs-td-02-b--b)');
    expect(result.broken).toEqual([
      'docs/td/01-a.md: 02-b.md#gone',
      'docs/td/01-a.md: ../nowhere.md',
    ]);
  });
});
