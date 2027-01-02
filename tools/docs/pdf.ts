// pnpm docs:pdf (design 09 §9.1, §9.4): each deliverable's PDF, built by pandoc in the pinned container with
// one template: a cover with the English title, the French subtitle, the version, the date and the commit
// SHA; a table of contents; page numbers. B01b builds the docs index; the step that writes each other
// deliverable adds it to DOCUMENTS, with its « Synthèse » page (09 §9.4). Needs Docker running.
// Usage: node tools/docs/pdf.ts
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { read, repoRoot } from '../checks/lib/repo.ts';
import { splitErd } from './pdf-erd.ts';
import { linkSources } from './pdf-links.ts';

/** pandoc 3.11 with TeX Live, pinned by digest (09 §5.11): a build tool, never shipped (ADR 0001). */
export const PANDOC_IMAGE =
  'pandoc/latex@sha256:cdbf139f607237498b412b3aa051008311d69b88006ab47550efba357af3b277';

/** mermaid-cli 12.0.0 with its own Chromium, pinned by digest: draws the diagrams (ADR 0001). */
export const MERMAID_IMAGE =
  'minlag/mermaid-cli@sha256:18938e53497376d524e04b1fc0bf7b6d61a491ce9ff7032bb2855d57155acb10';

const DIAGRAMS = 'dist/docs/diagrams';
/** Where the copies with rewritten links are built from (pdf-links.ts). */
const COPIES = 'dist/docs/src';
// No raw TeX and no math: either would run TeX, and Lua, from a chapter.
const FROM = '--from=markdown-raw_tex-raw_attribute-yaml_metadata_block-tex_math_dollars';
const DIAGRAM_FILTER = '--lua-filter=tools/docs/pdf-diagrams.lua';

export interface PdfDocument {
  /** Repo-relative Markdown files, in reading order. */
  sources: string[];
  /** The English title and the French subtitle of the cover. */
  title: string;
  subtitle: string;
  /** The file name before `-v<version>.pdf`, as 09 §9.1's Output column names it. */
  output: string;
  /** Where the pictures are looked for, when the sources are copies; else the sources' own folders. */
  resources?: string[];
}

/** A folder's chapter files by name: not its README, its card template or a dated run record. */
function chapters(folder: string): string[] {
  return readdirSync(join(repoRoot, 'docs', folder))
    .filter(
      (name) =>
        name.endsWith('.md') && !/^(README|_template)\.md$|^(dry-run|transcript)-/.test(name),
    )
    .filter((name) => name !== 'synthese.fr.md')
    .sort();
}

/** The « Synthèse » after the cover (09 §9.4), then the chapters. */
const deliverable = (folder: string, names = chapters(folder)): string[] =>
  ['synthese.fr.md', ...names].map((name) => `docs/${folder}/${name}`);

/** DG chapter 14 is `waf-integration.md` (09 §9.2): it reads between chapters 13 and 15. */
function deploymentChapters(): string[] {
  const names = chapters('dg').filter((name) => name !== 'waf-integration.md');
  names.splice(names.indexOf('15-operations-and-maintenance.md'), 0, 'waf-integration.md');
  return names;
}

const ERD = 'docs/generated/erd.md';

/** The generated pages the TD's chapters point to: its annexes. */
const TD_ANNEXES = [
  'rcm',
  'erd',
  'data-inventory',
  'rpc-catalogue',
  'settings',
  'notifications',
  'licences',
].map((name) => `docs/generated/${name}.md`);

/** 09 §9.1: the configuration reference sits inside the TD, the IG and the DG. */
const CONFIG_REFERENCE = 'docs/generated/config-reference.md';

export const DOCUMENTS: PdfDocument[] = [
  {
    sources: ['docs/README.md'],
    title: 'CoUSJ documentation index',
    subtitle: 'Guide de lecture',
    output: 'CoUSJ-Documentation-Index-Guide-de-lecture',
  },
  {
    sources: [...deliverable('td'), ...TD_ANNEXES, CONFIG_REFERENCE],
    title: 'CoUSJ technical documentation',
    subtitle: 'Documentation technique',
    output: 'CoUSJ-Technical-Documentation',
  },
  {
    sources: [...deliverable('ig'), CONFIG_REFERENCE],
    title: 'CoUSJ installation guide',
    subtitle: "Guide d'installation",
    output: 'CoUSJ-Installation-Guide',
  },
  {
    sources: [...deliverable('dg', deploymentChapters()), CONFIG_REFERENCE],
    title: 'CoUSJ deployment and operations guide',
    subtitle: "Guide de déploiement et d'exploitation",
    output: 'CoUSJ-Deployment-and-Operations-Guide',
  },
  {
    sources: deliverable('ug'),
    title: 'CoUSJ user guide',
    subtitle: 'Guide utilisateur',
    output: 'CoUSJ-User-Guide',
  },
  {
    sources: ['docs/ug/synthese.fr.md'],
    title: 'CoUSJ quick start',
    subtitle: 'Démarrage rapide',
    output: 'CoUSJ-Demarrage-rapide',
  },
  {
    sources: deliverable('sd'),
    title: 'CoUSJ security and privacy dossier',
    subtitle: 'Dossier de sécurité et de protection des données',
    output: 'CoUSJ-Security-and-Privacy-Dossier',
  },
  {
    sources: deliverable('fs'),
    title: 'CoUSJ functional specification',
    subtitle: 'Spécification fonctionnelle',
    output: 'CoUSJ-Functional-Specification',
  },
  {
    sources: deliverable('ag'),
    title: 'CoUSJ administration and moderation guide',
    subtitle: "Guide d'administration et de modération",
    output: 'CoUSJ-Administration-and-Moderation-Guide',
  },
  {
    sources: deliverable('handover', [
      'handover-plan.md',
      'accounts-inventory.md',
      'first-week-for-sti.md',
    ]),
    title: 'CoUSJ handover plan',
    subtitle: 'Plan de passation',
    output: 'CoUSJ-Handover-Plan',
  },
  {
    sources: ['docs/generated/rcm/synthese.fr.md', 'docs/generated/rcm.md'],
    title: 'CoUSJ requirements coverage matrix',
    subtitle: 'Matrice de couverture des exigences',
    output: 'CoUSJ-Requirements-Coverage-Matrix',
  },
];

export interface Build {
  version: string;
  /** The commit date, YYYY-MM-DD, so a commit always gives the same cover. */
  date: string;
  sha: string;
}

const folders = (sources: string[]): string[] => [
  ...new Set(sources.map((source) => posix.dirname(source))),
];

export const outputPath = (doc: PdfDocument, version: string): string =>
  `dist/docs/${doc.output}-v${version}.pdf`;

/** pandoc's arguments; every path is repo-relative, since the container sees the repository as its work folder. */
export function pandocArgs(doc: PdfDocument, build: Build): string[] {
  return [
    ...doc.sources,
    FROM,
    '--pdf-engine=lualatex',
    '--include-in-header=tools/docs/pdf-header.tex',
    '--lua-filter=tools/docs/pdf-records.lua',
    '--lua-filter=tools/docs/pdf-tables.lua',
    DIAGRAM_FILTER,
    '--lua-filter=tools/docs/pdf-code.lua',
    `--resource-path=${(doc.resources ?? folders(doc.sources)).join(':')}`,
    '--toc',
    '--toc-depth=2',
    `--metadata=title=${doc.title}`,
    `--metadata=subtitle=${doc.subtitle}`,
    `--metadata=date=Version ${build.version} · ${build.date} · commit ${build.sha}`,
    '--variable=classoption=titlepage',
    '--variable=papersize=a4',
    '--variable=geometry=margin=2.5cm',
    '--variable=colorlinks=true',
    `--output=${outputPath(doc, build.version)}`,
  ];
}

export interface Staged {
  /** The document, built from the copies. */
  doc: PdfDocument;
  /** The text of each copy, by its repo-relative path. */
  files: Map<string, string>;
  /** The links that lead nowhere (pdf-links.ts). */
  broken: string[];
}

/** One document's sources with their links rewritten for its PDF; the chapters stay as they are. */
export function staged(
  doc: PdfDocument,
  sha: string,
  text: (path: string) => string = read,
  exists?: (path: string) => boolean,
): Staged {
  const linked = linkSources(
    new Map(
      doc.sources.map((source) => [source, source === ERD ? splitErd(text(source)) : text(source)]),
    ),
    sha,
    exists,
  );
  const copy = (source: string) => `${COPIES}/${doc.output}/${source}`;
  return {
    doc: { ...doc, sources: doc.sources.map(copy), resources: folders(doc.sources) },
    files: new Map([...linked.files].map(([source, body]) => [copy(source), body])),
    broken: linked.broken,
  };
}

/** The first pass: pandoc reads the chapters and the filter writes each diagram out, building nothing. */
export const collectArgs = (doc: PdfDocument): string[] => [
  ...doc.sources,
  FROM,
  DIAGRAM_FILTER,
  '--to=native',
  '--output=/dev/null',
];

/** One container draws every collected diagram; it sees their folder and nothing else. */
export const mermaidArgs = (folder: string, user: string[]): string[] => [
  'run',
  '--rm',
  ...user,
  '--network=none',
  '--env=HOME=/tmp',
  `--volume=${folder}:/data`,
  '--entrypoint=sh',
  MERMAID_IMAGE,
  '-c',
  'for f in *.mmd; do [ -e "$f" ] || continue; /home/mermaidcli/node_modules/.bin/mmdc ' +
    '-p /puppeteer-config.json -q -i "$f" -o "${f%.mmd}.pdf" || { echo "$f"; cat "$f"; exit 1; }; done',
];

/** The lines where LaTeX dropped a character no font has: the PDF would show a gap. */
export const missingCharacters = (log: string): string[] =>
  log.split(/\r?\n/).filter((line) => line.includes('Missing character'));

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' }).trim();
}

function currentBuild(): Build {
  const { version } = JSON.parse(read('package.json')) as { version: string };
  const dirty = git(['status', '--porcelain']) !== '';
  const sha = git(['rev-parse', '--short=12', 'HEAD']);
  return {
    version,
    date: git(['log', '-1', '--format=%cs']),
    sha: dirty ? `${sha} (with uncommitted changes)` : sha,
  };
}

/* v8 ignore next -- @preserve */
function main(): void {
  const build = currentBuild();
  const diagrams = join(repoRoot, DIAGRAMS);
  rmSync(diagrams, { recursive: true, force: true });
  rmSync(join(repoRoot, COPIES), { recursive: true, force: true });
  mkdirSync(diagrams, { recursive: true });
  // On Linux the container writes as the caller, not as root; TeX keeps its font cache in /tmp.
  const user =
    process.getuid === undefined || process.getgid === undefined
      ? []
      : ['--user', `${String(process.getuid())}:${String(process.getgid())}`];
  const docker = (args: string[]) => spawnSync('docker', args, { encoding: 'utf8' });
  const pandoc = (args: string[]) =>
    docker([
      'run',
      '--rm',
      ...user,
      '--network=none',
      '--env=TEXMFVAR=/tmp/texmf-var',
      // The repository is read-only to the container; it writes only under dist/docs.
      `--volume=${repoRoot.replace(/[\\/]$/, '')}:/data:ro`,
      `--volume=${join(repoRoot, 'dist', 'docs')}:/data/dist/docs`,
      '--workdir=/data',
      PANDOC_IMAGE,
      ...args,
    ]);
  const orStop = (step: string, run: ReturnType<typeof docker>): void => {
    if (run.error === undefined && run.status === 0) return;
    console.error(`docs:pdf: ${step} failed (is Docker running?)`);
    console.error(run.error?.message ?? `${run.stdout}${run.stderr}`);
    process.exit(1);
  };
  // The links point at the repository at the built commit, by its full SHA.
  const head = git(['rev-parse', 'HEAD']);
  const documents = DOCUMENTS.map((source) => {
    const copy = staged(source, head, read, (path) => existsSync(join(repoRoot, path)));
    for (const [path, body] of copy.files) {
      mkdirSync(dirname(join(repoRoot, path)), { recursive: true });
      writeFileSync(join(repoRoot, path), body);
    }
    for (const link of copy.broken) console.warn(`docs:pdf: a link leads nowhere: ${link}`);
    return copy.doc;
  });
  for (const doc of documents) orStop('reading the diagrams', pandoc(collectArgs(doc)));
  orStop('drawing the diagrams', docker(mermaidArgs(diagrams, user)));
  let failed = false;
  for (const doc of documents) {
    const run = pandoc(pandocArgs(doc, build));
    const log = `${run.stdout}${run.stderr}`;
    const missing = missingCharacters(log);
    const output = outputPath(doc, build.version);
    if (run.error !== undefined || run.status !== 0) {
      failed = true;
      console.error(`docs:pdf: ${output} failed (is Docker running?)`);
      console.error(run.error?.message ?? log);
    } else if (missing.length > 0) {
      failed = true;
      console.error(`docs:pdf: ${output} lacks characters no font has (tools/docs/pdf-header.tex)`);
      for (const line of [...new Set(missing)]) console.error(`  ${line}`);
    } else {
      const kb = Math.round(statSync(join(repoRoot, output)).size / 1024);
      console.log(`docs:pdf: ${output} (${String(kb)} KB, commit ${build.sha})`);
    }
  }
  if (failed) process.exit(1);
  // The working files are not deliverables: weekly.yml uploads all of dist/docs.
  rmSync(diagrams, { recursive: true, force: true });
  rmSync(join(repoRoot, COPIES), { recursive: true, force: true });
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
