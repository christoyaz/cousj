import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { read, repoRoot } from '../checks/lib/repo.ts';
import {
  collectArgs,
  DOCUMENTS,
  MERMAID_IMAGE,
  mermaidArgs,
  missingCharacters,
  outputPath,
  pandocArgs,
  staged,
  type PdfDocument,
} from './pdf.ts';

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
    // Raw TeX in a chapter would run inside LaTeX and could read or write files.
    expect(args).toContain(
      '--from=markdown-raw_tex-raw_attribute-yaml_metadata_block-tex_math_dollars',
    );
    expect(args).toContain('--pdf-engine=lualatex');
    expect(args).toContain('--include-in-header=tools/docs/pdf-header.tex');
    expect(args).toContain('--lua-filter=tools/docs/pdf-tables.lua');
    expect(args).toContain('--lua-filter=tools/docs/pdf-code.lua');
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

  // A picture that floats past a long table pushed the rest of a page off the sheet: text was lost.
  it('keeps every figure where it stands', () => {
    expect(read('tools/docs/pdf-header.tex')).toContain('\\floatplacement{figure}{H}');
  });

  // Raw LaTeX in a heading has no text for the PDF's bookmarks: the code in it vanished from them.
  it('leaves the code of a heading to pandoc', () => {
    expect(read('tools/docs/pdf-code.lua')).toContain("traverse = 'topdown'");
    expect(read('tools/docs/pdf-code.lua')).toContain('Header = function(header)');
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
      ['CoUSJ-Demarrage-rapide', 'Démarrage rapide'],
      ['CoUSJ-Security-and-Privacy-Dossier', 'Dossier de sécurité et de protection des données'],
      ['CoUSJ-Functional-Specification', 'Spécification fonctionnelle'],
      ['CoUSJ-Administration-and-Moderation-Guide', "Guide d'administration et de modération"],
      ['CoUSJ-Handover-Plan', 'Plan de passation'],
      ['CoUSJ-Requirements-Coverage-Matrix', 'Matrice de couverture des exigences'],
    ]);
  });

  // 09 §9.4: a « Synthèse » after the cover of every PDF, from the synthese.fr.md of its folder.
  it('puts the « Synthèse » first, then the chapters in their order', () => {
    for (const doc of DOCUMENTS.slice(1).filter((one) => one.output !== 'CoUSJ-Demarrage-rapide')) {
      expect(doc.sources[0]).toMatch(/\/synthese\.fr\.md$/);
    }
    const dg = DOCUMENTS.find((doc) => doc.output.includes('Deployment'))?.sources ?? [];
    const at = (name: string) => dg.indexOf(`docs/dg/${name}`);
    expect(at('13-incident-response.md')).toBeLessThan(at('waf-integration.md'));
    expect(at('waf-integration.md')).toBeLessThan(at('15-operations-and-maintenance.md'));
    // The annex closes the guide; only the configuration reference (09 §9.1) follows it.
    expect(at('annex.md')).toBe(dg.length - 2);
  });

  it('leaves out no chapter and lists none twice', () => {
    // Not chapters: the folder's README, the card template, and dated run records.
    const notAChapter = /^(README|_template)\.md$|^(dry-run|transcript)-/;
    // The quick start repeats the user guide's « Synthèse »; the generated reference sits in three documents.
    const listed = DOCUMENTS.slice(1)
      .filter((doc) => doc.output !== 'CoUSJ-Demarrage-rapide')
      .flatMap((doc) => doc.sources)
      .filter((source) => !source.startsWith('docs/generated/'));
    const onDisk = ['td', 'ig', 'dg', 'ug', 'sd', 'fs', 'ag', 'handover'].flatMap((folder) =>
      readdirSync(join(repoRoot, 'docs', folder))
        .filter((name) => name.endsWith('.md') && !notAChapter.test(name))
        .map((name) => `docs/${folder}/${name}`),
    );
    expect([...listed].sort()).toEqual(onDisk.sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  const sourcesOf = (output: string): string[] =>
    DOCUMENTS.find((doc) => doc.output === output)?.sources ?? [];

  it('builds the French quick start on its own (09 §9.2)', () => {
    expect(sourcesOf('CoUSJ-Demarrage-rapide')).toEqual(['docs/ug/synthese.fr.md']);
  });

  it('ends the TD, the IG and the DG with the configuration reference (09 §9.1)', () => {
    for (const output of [
      'CoUSJ-Technical-Documentation',
      'CoUSJ-Installation-Guide',
      'CoUSJ-Deployment-and-Operations-Guide',
    ]) {
      expect(sourcesOf(output).at(-1)).toBe('docs/generated/config-reference.md');
    }
  });

  // 09 §9.5: the matrix is also a document of its own, opened by its generated « Synthèse ».
  it('builds the coverage matrix on its own', () => {
    expect(sourcesOf('CoUSJ-Requirements-Coverage-Matrix')).toEqual([
      'docs/generated/rcm/synthese.fr.md',
      'docs/generated/rcm.md',
    ]);
  });

  it('opens the handover plan with the plan itself', () => {
    expect(sourcesOf('CoUSJ-Handover-Plan')).toEqual(
      ['synthese.fr', 'handover-plan', 'accounts-inventory', 'first-week-for-sti'].map(
        (name) => `docs/handover/${name}.md`,
      ),
    );
  });

  it('keeps the numbered chapters of the TD and the FS whole and in order', () => {
    for (const [output, prefix] of [
      ['CoUSJ-Technical-Documentation', ''],
      ['CoUSJ-Functional-Specification', 'FS-'],
    ] as const) {
      const numbers = sourcesOf(output).flatMap((source) => {
        const found = new RegExp(`/${prefix}(\\d\\d)-`).exec(source);
        return found === null ? [] : [Number(found[1])];
      });
      expect(numbers.length).toBeGreaterThan(8);
      expect(numbers).toEqual(numbers.map((_, at) => at + 1));
    }
  });

  // pandoc reads `<name>` as an HTML tag and drops it, so the words vanish from the PDF.
  it('has no bare <word> in a hand-written chapter', () => {
    const written = DOCUMENTS.flatMap((doc) => doc.sources).filter(
      (source) => !source.startsWith('docs/generated/'),
    );
    const bare = written.flatMap((source) => {
      const prose = read(source)
        .replace(/<\x21--[\s\S]*?--\x3e/g, '')
        .replace(/^ *(\x60{3}|~~~)[\s\S]*?^ *\1 *$/gm, '')
        .replace(/(\x60+)[\s\S]*?\1/g, '');
      return (prose.match(/(?<!\\)<\/?[A-Za-z][\w-]*>/g) ?? []).map((tag) => `${source} ${tag}`);
    });
    expect(bare).toEqual([]);
  });

  // The chapters point to these generated pages: they travel inside the TD.
  it('gives the TD its generated pages as annexes, before the configuration reference', () => {
    expect(sourcesOf('CoUSJ-Technical-Documentation').slice(-8)).toEqual(
      [
        'rcm',
        'erd',
        'data-inventory',
        'rpc-catalogue',
        'settings',
        'notifications',
        'licences',
        'config-reference',
      ].map((name) => `docs/generated/${name}.md`),
    );
  });

  // The links of the chapters lead nowhere in a PDF: it is built from copies whose links do (pdf-links.ts).
  it('builds from copies with the links rewritten, still finding the pictures of the chapters', () => {
    const doc = { ...index, sources: ['docs/td/01-a.md', 'docs/generated/c.md'] };
    const text = new Map([
      ['docs/td/01-a.md', '# A\n\n[c](../generated/c.md) [x](../rcm.yaml)\n'],
      ['docs/generated/c.md', '# C\n'],
    ]);
    const copy = staged(doc, 'abc', (path) => text.get(path) ?? '');
    expect(copy.doc.sources).toEqual(
      doc.sources.map((source) => `dist/docs/src/${doc.output}/${source}`),
    );
    expect([...copy.files.keys()]).toEqual(copy.doc.sources);
    const first = copy.files.get(copy.doc.sources[0] ?? '');
    expect(first).toContain('[c](#docs-generated-c--c)');
    expect(first).toContain('/blob/abc/docs/rcm.yaml)');
    expect(pandocArgs(copy.doc, build)).toContain('--resource-path=docs/td:docs/generated');
    expect(pandocArgs(copy.doc, build)).toContain(`--output=dist/docs/${doc.output}-v0.1.0.pdf`);
  });

  // A row taller than a page is cut at its foot, and eleven columns leave a few letters a line: the text was
  // lost (the RPC catalogue) or ran to hundreds of pages (the data inventory).
  it('prints a table too wide or too tall for the page as one entry a row, before the widths are set', () => {
    const args = pandocArgs(index, build);
    const at = args.indexOf('--lua-filter=tools/docs/pdf-records.lua');
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(args.indexOf('--lua-filter=tools/docs/pdf-tables.lua'));
    expect(read('tools/docs/pdf-records.lua')).toContain('function Table(');
  });

  // 09 §9.4: a diagram is a picture in the PDF, not its source.
  describe('Mermaid diagrams', () => {
    const doc = { ...index, sources: ['docs/td/01-a.md', 'docs/td/02-b.md'] };

    it('replaces them before long code lines are wrapped', () => {
      const args = pandocArgs(doc, build);
      const at = args.indexOf('--lua-filter=tools/docs/pdf-diagrams.lua');
      expect(at).toBeGreaterThan(-1);
      expect(at).toBeLessThan(args.indexOf('--lua-filter=tools/docs/pdf-code.lua'));
    });

    it('collects them with the reader the build uses, so both see the same text', () => {
      const args = collectArgs(doc);
      expect(args.slice(0, 2)).toEqual(doc.sources);
      expect(args).toContain(pandocArgs(doc, build).find((arg) => arg.startsWith('--from=')));
      expect(args).toContain('--lua-filter=tools/docs/pdf-diagrams.lua');
      expect(args).toContain('--to=native');
    });

    it('draws them in a pinned container with no network that sees only the diagrams', () => {
      expect(MERMAID_IMAGE).toMatch(/^minlag\/mermaid-cli@sha256:[0-9a-f]{64}$/);
      const args = mermaidArgs('/repo/dist/docs/diagrams', ['--user', '1:1']);
      expect(args).toContain('--network=none');
      expect(args.filter((arg) => arg.startsWith('--volume='))).toEqual([
        '--volume=/repo/dist/docs/diagrams:/data',
      ]);
      expect(args.slice(args.indexOf('--user'), args.indexOf('--user') + 2)).toEqual([
        '--user',
        '1:1',
      ]);
      expect(args).toContain(MERMAID_IMAGE);
    });

    // A diagram that was not drawn must stop the build, never print as source.
    it('fails the build on a diagram with no picture', () => {
      expect(read('tools/docs/pdf-diagrams.lua')).toContain('error(');
    });
  });
});
