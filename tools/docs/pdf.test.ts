import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { DOCUMENTS, missingCharacters, outputPath, pandocArgs, type PdfDocument } from './pdf.ts';

const index = DOCUMENTS[0] as PdfDocument;
const build = { version: '0.1.0', date: '2026-10-17', sha: '01adc6f1a2b3' };

describe('docs:pdf', () => {
  it('names the index PDF as 09 §9.1 does', () => {
    expect(outputPath(index, '0.1.0')).toBe(
      'dist/docs/CoUSJ-Documentation-Index-Guide-de-lecture-v0.1.0.pdf',
    );
  });

  it('builds a cover with the English title, the French subtitle, the version, date and SHA', () => {
    const args = pandocArgs(index, build);
    expect(args[0]).toBe('docs/README.md');
    expect(args).toContain('--metadata=title=CoUSJ documentation index');
    expect(args).toContain('--metadata=subtitle=Guide de lecture');
    expect(args).toContain('--metadata=date=Version 0.1.0 · 2026-10-17 · commit 01adc6f1a2b3');
    expect(args).toContain('--variable=classoption=titlepage');
  });

  it('adds a table of contents, the font fallbacks and the output path', () => {
    const args = pandocArgs(index, build);
    expect(args).toContain('--toc');
    // pandoc's own Markdown wraps the cells of a wide table; its GFM reader lets them run off the page.
    expect(args).toContain('--from=markdown');
    expect(args).toContain('--pdf-engine=lualatex');
    expect(args).toContain('--include-in-header=tools/docs/pdf-header.tex');
    expect(args).toContain('--lua-filter=tools/docs/pdf-tables.lua');
    expect(args).toContain('--resource-path=docs');
    expect(args.at(-1)).toBe(
      '--output=dist/docs/CoUSJ-Documentation-Index-Guide-de-lecture-v0.1.0.pdf',
    );
  });

  it('keeps the sources in reading order and lists each folder once for the images', () => {
    const doc = {
      ...index,
      sources: ['docs/td/01-a.md', 'docs/td/02-b.md', 'docs/generated/c.md'],
    };
    const args = pandocArgs(doc, build);
    expect(args.slice(0, 3)).toEqual(doc.sources);
    expect(args).toContain('--resource-path=docs/td:docs/generated');
  });

  it('reports the characters no font has', () => {
    const log = [
      '[WARNING] Missing character: There is no ✗ (U+2717) in font [lmroman10-regular]',
      'Output written.',
    ].join('\r\n');
    expect(missingCharacters(log)).toEqual([
      '[WARNING] Missing character: There is no ✗ (U+2717) in font [lmroman10-regular]',
    ]);
    expect(missingCharacters('Output written.')).toEqual([]);
  });

  it('builds every written deliverable of 09 §9.1, not only the index', () => {
    expect(DOCUMENTS.map((doc) => [doc.output, doc.subtitle])).toEqual([
      ['CoUSJ-Documentation-Index-Guide-de-lecture', 'Guide de lecture'],
      ['CoUSJ-Technical-Documentation', 'Documentation technique'],
      ['CoUSJ-Installation-Guide', "Guide d'installation"],
      ['CoUSJ-Deployment-and-Operations-Guide', "Guide de déploiement et d'exploitation"],
      ['CoUSJ-User-Guide', 'Guide utilisateur'],
      ['CoUSJ-Security-and-Privacy-Dossier', 'Dossier de sécurité et de protection des données'],
      ['CoUSJ-Functional-Specification', 'Spécification fonctionnelle'],
      ['CoUSJ-Administration-and-Moderation-Guide', "Guide d'administration et de modération"],
      ['CoUSJ-Handover-Plan', 'Plan de passation'],
    ]);
  });

  // 09 §9.4: a « Synthèse » after the cover of every PDF, from the synthese.fr.md of its folder.
  it('puts the « Synthèse » first, then the chapters in their order', () => {
    for (const doc of DOCUMENTS.slice(1)) {
      expect(doc.sources[0]).toMatch(/\/synthese\.fr\.md$/);
    }
    const dg = DOCUMENTS.find((doc) => doc.output.includes('Deployment'))?.sources ?? [];
    const at = (name: string) => dg.indexOf(`docs/dg/${name}`);
    expect(at('13-incident-response.md')).toBeLessThan(at('waf-integration.md'));
    expect(at('waf-integration.md')).toBeLessThan(at('15-operations-and-maintenance.md'));
    expect(at('annex.md')).toBe(dg.length - 1);
  });

  it('leaves out no chapter and lists none twice', () => {
    // Not chapters: the folder's README, the card template, and dated run records.
    const notAChapter = /^(README|_template)\.md$|^(dry-run|transcript)-/;
    const listed = DOCUMENTS.flatMap((doc) => doc.sources).slice(1);
    const onDisk = ['td', 'ig', 'dg', 'ug', 'sd', 'fs', 'ag', 'handover'].flatMap((folder) =>
      readdirSync(join(repoRoot, 'docs', folder))
        .filter((name) => name.endsWith('.md') && !notAChapter.test(name))
        .map((name) => `docs/${folder}/${name}`),
    );
    expect([...listed].sort()).toEqual(onDisk.sort());
    expect(new Set(listed).size).toBe(listed.length);
  });
});
