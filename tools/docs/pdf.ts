// pnpm docs:pdf (design 09 §9.1, §9.4): each deliverable's PDF, built by pandoc in the pinned container with
// one template: a cover with the English title, the French subtitle, the version, the date and the commit
// SHA; a table of contents; page numbers. B01b builds the docs index; the step that writes each other
// deliverable adds it to DOCUMENTS, with its « Synthèse » page (09 §9.4). Needs Docker running.
// Usage: node tools/docs/pdf.ts
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { read, repoRoot } from '../checks/lib/repo.ts';

/** pandoc 3.11 with TeX Live, pinned by digest (09 §5.11): a build tool, never shipped (ADR 0001). */
export const PANDOC_IMAGE =
  'pandoc/latex@sha256:cdbf139f607237498b412b3aa051008311d69b88006ab47550efba357af3b277';

export interface PdfDocument {
  /** Repo-relative Markdown files, in reading order. */
  sources: string[];
  /** The English title and the French subtitle of the cover. */
  title: string;
  subtitle: string;
  /** The file name before `-v<version>.pdf`, as 09 §9.1's Output column names it. */
  output: string;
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
    sources: [...deliverable('td'), CONFIG_REFERENCE],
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
];

export interface Build {
  version: string;
  /** The commit date, YYYY-MM-DD, so a commit always gives the same cover. */
  date: string;
  sha: string;
}

export const outputPath = (doc: PdfDocument, version: string): string =>
  `dist/docs/${doc.output}-v${version}.pdf`;

/** pandoc's arguments; every path is repo-relative, since the container sees the repository as its work folder. */
export function pandocArgs(doc: PdfDocument, build: Build): string[] {
  const folders = [...new Set(doc.sources.map((source) => posix.dirname(source)))];
  return [
    ...doc.sources,
    // No raw TeX and no math: either would run TeX, and Lua, from a chapter.
    '--from=markdown-raw_tex-raw_attribute-yaml_metadata_block-tex_math_dollars',
    '--pdf-engine=lualatex',
    '--include-in-header=tools/docs/pdf-header.tex',
    '--lua-filter=tools/docs/pdf-tables.lua',
    '--lua-filter=tools/docs/pdf-code.lua',
    `--resource-path=${folders.join(':')}`,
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
  mkdirSync(join(repoRoot, 'dist', 'docs'), { recursive: true });
  // On Linux the container writes as the caller, not as root; TeX keeps its font cache in /tmp.
  const user =
    process.getuid === undefined || process.getgid === undefined
      ? []
      : ['--user', `${String(process.getuid())}:${String(process.getgid())}`];
  let failed = false;
  for (const doc of DOCUMENTS) {
    const run = spawnSync(
      'docker',
      [
        'run',
        '--rm',
        ...user,
        '--network=none',
        '--env=TEXMFVAR=/tmp/texmf-var',
        // The repository is read-only to the container; it writes only its PDFs.
        `--volume=${repoRoot.replace(/[\\/]$/, '')}:/data:ro`,
        `--volume=${join(repoRoot, 'dist', 'docs')}:/data/dist/docs`,
        '--workdir=/data',
        PANDOC_IMAGE,
        ...pandocArgs(doc, build),
      ],
      { encoding: 'utf8' },
    );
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
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
