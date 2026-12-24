// The public pages of B43 (design 01 §7.1, 08 §20.8): `pnpm www:gen` writes www/ (what a deploy copies to the host's
// www folder) and www-pending/ (frames that a deploy never copies) from the latest published privacy notice and
// charter. The text is read from the migrations (the last `private.publish_legal_document` call of each kind wins),
// so the pages and the app show the same words; tools/www/build.test.ts turns red when the two differ.
// The pages are plain HTML: no script, no frame, no form, no image, one same-origin style sheet, and every text is
// escaped. The Markdown read is the app's small subset (apps/mobile/src/lib/markdown-lite.ts, 05 §2): `#` to `###`
// headings, `-` or `*` bullets, `**bold**`, and a link only when its address is https, in printable ASCII, with a host
// and no user name; any other link stays as the text it was written as, so no word is lost. It is written again here
// because a script of tools/ cannot import the app's module (another project, CommonJS); the test compares the words.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const ROOT = join(import.meta.dirname, '../..');

export interface PublishedText {
  kind: string;
  version: string;
  title: string;
  bodyMd: string;
}

/** The pages a deploy copies: where each is written and which published text it shows. */
export const PAGES = [
  { path: 'privacy/index.html', kind: 'privacy_notice' },
  { path: 'charter/index.html', kind: 'charter' },
] as const;

/** The frames of pages whose wording is not decided: outside www/, so no deploy copies them. */
export const FRAME_PAGES = [{ path: 'www-pending/delete-account/index.html' }] as const;

const PUBLISH =
  /private\.publish_legal_document\(\s*[^,]+,\s*'([a-z_]+)',\s*'([^']+)',\s*'([^']*)',\s*\$legal\$([\s\S]*?)\$legal\$/gu;

/** The latest published text of each kind, from the migrations in file order (a later call replaces an earlier). */
export function publishedTexts(migrationsDir: string): Map<string, PublishedText> {
  const latest = new Map<string, PublishedText>();
  for (const name of readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort()) {
    const sql = readFileSync(join(migrationsDir, name), 'utf8');
    for (const match of sql.matchAll(PUBLISH)) {
      const [, kind = '', version = '', title = '', bodyMd = ''] = match;
      latest.set(kind, { kind, version, title, bodyMd });
    }
  }
  return latest;
}

type Span = { kind: 'text' | 'bold'; text: string } | { kind: 'link'; text: string; url: string };
type Block =
  | { kind: 'heading'; level: number; spans: Span[] }
  | { kind: 'paragraph' | 'bullet'; spans: Span[] };

const HEADING = /^(#{1,3})[ \t]+(\S.*)$/su;
const BULLET = /^[-*][ \t]+(\S.*)$/su;
const BOLD = /^\*\*(\S(?:[^*]*\S)?)\*\*/u;
const LINK = /^\[([^[\]]*\S[^[\]]*)\]\(([^()[\]<>\s]*)\)/u;
const PRINTABLE_ASCII = /^[!-~]+$/u;

/** The parsed https address of a link, or null for anything else (08 BR-10.2). */
function httpsUrl(raw: string): string | null {
  if (!/^https:\/\//iu.test(raw) || !PRINTABLE_ASCII.test(raw)) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' &&
      url.hostname !== '' &&
      url.username === '' &&
      url.password === ''
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function readSpans(line: string): Span[] {
  const spans: Span[] = [];
  let text = '';
  const flush = (): void => {
    if (text !== '') spans.push({ kind: 'text', text });
    text = '';
  };
  for (let at = 0; at < line.length;) {
    const rest = line.slice(at);
    const bold = line.charAt(at) === '*' ? BOLD.exec(rest) : null;
    const link = line.charAt(at) === '[' ? LINK.exec(rest) : null;
    const url = link === null ? null : httpsUrl(link[2] ?? '');
    if (bold?.[1] !== undefined) {
      flush();
      spans.push({ kind: 'bold', text: bold[1] });
      at += bold[0].length;
    } else if (link?.[1] !== undefined && url !== null) {
      flush();
      spans.push({ kind: 'link', text: link[1], url });
      at += link[0].length;
    } else {
      text += line.charAt(at);
      at += 1;
    }
  }
  flush();
  return spans;
}

/** The blocks of a text: lines are trimmed, a blank line ends a block, a plain line joins the paragraph or bullet above. */
function readBlocks(bodyMd: string): Block[] {
  const blocks: Block[] = [];
  let open: { kind: 'paragraph' | 'bullet'; text: string } | null = null;
  const close = (): void => {
    if (open !== null) blocks.push({ kind: open.kind, spans: readSpans(open.text) });
    open = null;
  };
  for (const raw of bodyMd.split(/\r\n|\r|\n/u)) {
    const line = raw.trim();
    const heading = HEADING.exec(line);
    const bullet = BULLET.exec(line);
    if (line === '') close();
    else if (heading?.[2] !== undefined) {
      close();
      blocks.push({
        kind: 'heading',
        level: heading[1]?.length ?? 1,
        spans: readSpans(heading[2]),
      });
    } else if (bullet?.[1] !== undefined) {
      close();
      open = { kind: 'bullet', text: bullet[1] };
    } else if (open === null) open = { kind: 'paragraph', text: line };
    else open.text += ` ${line}`;
  }
  close();
  return blocks;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function spanHtml(span: Span): string {
  if (span.kind === 'bold') return `<strong>${escapeHtml(span.text)}</strong>`;
  if (span.kind === 'link') {
    return `<a href="${escapeHtml(span.url)}" rel="noopener noreferrer">${escapeHtml(span.text)}</a>`;
  }
  return escapeHtml(span.text);
}

function blocksHtml(blocks: Block[]): string {
  const out: string[] = [];
  let bullets: string[] = [];
  const flush = (): void => {
    if (bullets.length === 0) return;
    out.push(`<ul>\n${bullets.join('\n')}\n</ul>`);
    bullets = [];
  };
  for (const block of blocks) {
    const inner = block.spans.map(spanHtml).join('');
    if (block.kind === 'bullet') {
      bullets.push(`<li>${inner}</li>`);
      continue;
    }
    flush();
    // The page's own title is the h1, so a text's level-1 heading is an h2, and so on.
    out.push(
      block.kind === 'heading'
        ? `<h${String(block.level + 1)}>${inner}</h${String(block.level + 1)}>`
        : `<p>${inner}</p>`,
    );
  }
  flush();
  return out.join('\n');
}

function shell(title: string, main: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · CoUSJ</title>
<link rel="stylesheet" href="/site.css">
</head>
<body>
<main>
${main}
</main>
</body>
</html>
`;
}

/** A published text as a page: its title, then its body, word for word. */
export function renderPage(text: { title: string; bodyMd: string }): string {
  return shell(
    text.title,
    `<h1>${escapeHtml(text.title)}</h1>\n${blocksHtml(readBlocks(text.bodyMd))}`,
  );
}

/** The frame of the account-deletion page: no wording of its own until the student decides it. */
export function renderFrame(): string {
  return shell(
    'Delete your account',
    '<h1>Delete your account</h1>\n<p>The text of this page is not published yet.</p>',
  );
}

/** The site's front page: what `GET /` answers (the uptime probe reads it) and the two links. */
export function renderIndex(): string {
  return shell(
    'CoUSJ',
    '<h1>CoUSJ</h1>\n<ul>\n<li><a href="/privacy/">Privacy notice</a></li>\n<li><a href="/charter/">Charter</a></li>\n</ul>',
  );
}

/** The one style sheet: the design tokens' variables as they are built, then the page's layout in them. */
export function siteCss(): string {
  const tokens = readFileSync(join(ROOT, 'packages/design-tokens/dist/tokens.css'), 'utf8')
    .split('\n')
    .filter((line) => !line.startsWith('/*'))
    .join('\n')
    .trim();
  return `/* The public pages (B43). Generated by tools/www/build.ts: run \`pnpm www:gen\`. Colours are the design tokens. */
${tokens}

html {
  background: var(--background);
  color: var(--foreground);
  font-family: system-ui, sans-serif;
  line-height: 1.5;
}

body {
  margin: 0;
}

main {
  box-sizing: border-box;
  max-inline-size: 42rem;
  margin-inline: auto;
  padding-block: 2rem;
  padding-inline: 1rem;
}

h1,
h2,
h3,
h4 {
  line-height: 1.25;
}

h2 {
  margin-block-start: 2rem;
  padding-block-end: 0.25rem;
  border-block-end: 1px solid var(--border);
}

ul {
  padding-inline-start: 1.5rem;
}

a {
  color: var(--primary);
}

a:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}
`;
}

/** Every generated file, by its path from the repository root. */
export function generatedFiles(migrationsDir: string): Map<string, string> {
  const texts = publishedTexts(migrationsDir);
  const files = new Map<string, string>();
  for (const page of PAGES) {
    const text = texts.get(page.kind);
    if (text === undefined) throw new Error(`no published ${page.kind} in the migrations`);
    files.set(`www/${page.path}`, renderPage(text));
  }
  files.set('www/index.html', renderIndex());
  files.set('www/site.css', siteCss());
  for (const frame of FRAME_PAGES) files.set(frame.path, renderFrame());
  return files;
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  try {
    const files = generatedFiles(join(ROOT, 'supabase/migrations'));
    for (const [path, content] of files) {
      mkdirSync(dirname(join(ROOT, path)), { recursive: true });
      writeFileSync(join(ROOT, path), content);
    }
    console.log(`www:gen: wrote ${String(files.size)} files`);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}
