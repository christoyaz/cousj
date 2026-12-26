// The public pages of B43 (design 01 §7.1, 08 §20.8): `pnpm www:gen` writes www/ (what a deploy copies to the host's
// www folder) and www-pending/ (pages a deploy never copies yet) from the latest published privacy notice and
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

/** Pages not published yet: outside www/, so no deploy copies them. */
export const FRAME_PAGES = [{ path: 'www-pending/delete-account/index.html' }] as const;

// The body of a text sits between two `$legal$` tags (the published texts' own form); the rest of a migration is read with its comments removed,
// so a call that is commented out is not a publication. A title may carry SQL's doubled apostrophe.
const LEGAL_BODY = /\$legal\$([\s\S]*?)\$legal\$/gu;
const CALL =
  /publish_legal_document\(\s*(?:[^,()]|\((?:[^()]|\([^()]*\))*\))+,\s*'([a-z_]+)',\s*'([^']+)',\s*'((?:[^']|'')*)',\s*@@BODY(\d+)@@/gu;
// Any call that names its kind as a quoted word, which is how a text is published (the admin function passes a
// variable). A call of this form that could not be parsed stops the build; every other way a text could reach the
// database is caught by the list of migrations in build.test.ts, which stops the build for any migration not on it.
const LITERAL_CALL = /publish_legal_document\(\s*(?:[^,()]|\((?:[^()]|\([^()]*\))*\))+,\s*'/gu;

/** The published texts of some migrations, given in order: a later call of a kind replaces an earlier one. */
export function parsePublished(migrations: string[]): Map<string, PublishedText> {
  const latest = new Map<string, PublishedText>();
  for (const sql of migrations) {
    const bodies: string[] = [];
    const code = sql
      .replace(LEGAL_BODY, (_all, body: string) => {
        bodies.push(body);
        return `@@BODY${String(bodies.length - 1)}@@`;
      })
      .replace(/--[^\n]*|\/\*[\s\S]*?\*\//gu, '');
    let parsed = 0;
    for (const match of code.matchAll(CALL)) {
      const [, kind = '', version = '', title = '', index = '0'] = match;
      latest.set(kind, {
        kind,
        version,
        title: title.replaceAll("''", "'"),
        bodyMd: bodies[Number(index)] ?? '',
      });
      parsed += 1;
    }
    const called = [...code.matchAll(LITERAL_CALL)].length;
    if (called !== parsed) {
      throw new Error(
        `${String(called)} publish_legal_document calls name their kind, but ${String(parsed)} could be read: ` +
          'tools/www/build.ts must read this form before the pages can follow it',
      );
    }
  }
  return latest;
}

/** The latest published text of each kind, from the migrations in file order. */
export function publishedTexts(migrationsDir: string): Map<string, PublishedText> {
  const names = readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();
  return parsePublished(names.map((name) => readFileSync(join(migrationsDir, name), 'utf8')));
}

type Span = { kind: 'text' | 'bold'; text: string } | { kind: 'link'; text: string; url: string };
type Block =
  | { kind: 'heading'; level: number; spans: Span[] }
  | { kind: 'paragraph' | 'bullet'; spans: Span[] };

const HEADING = /^(#{1,3})[ \t]+(\S.*)$/su;
const BULLET = /^[-*][ \t]+(\S.*)$/su;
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

/** The end of a `[text](url)` that starts at `open`, or null: the app's own scan (markdown-lite linkShapeAt). */
function linkShapeAt(source: string, open: number): { close: number; end: number } | null {
  let close = open + 1;
  while (close < source.length && source[close] !== ']') {
    if (source[close] === '[') return null;
    close += 1;
  }
  if (close >= source.length || source[close + 1] !== '(') return null;
  let end = close + 2;
  while (end < source.length && !/[()[\]<>\s]/u.test(source.charAt(end))) end += 1;
  return source[end] === ')' ? { close, end } : null;
}

/** The spans of one block's text, as the app reads them (markdown-lite parseSpans): nothing else is read. */
function readSpans(source: string): Span[] {
  const spans: Span[] = [];
  let text = '';
  const flush = (): void => {
    if (text !== '') spans.push({ kind: 'text', text });
    text = '';
  };
  let at = 0;
  while (at < source.length) {
    const char = source.charAt(at);
    if (char === '*' && source[at + 1] === '*') {
      const close = source.indexOf('**', at + 2);
      const inner = close === -1 ? '' : source.slice(at + 2, close);
      if (inner !== '' && inner.trim() === inner) {
        flush();
        spans.push({ kind: 'bold', text: inner });
        at = close + 2;
      } else {
        text += '**';
        at += 2;
      }
      continue;
    }
    if (char === '!' && source[at + 1] === '[') {
      const image = linkShapeAt(source, at + 1);
      if (image !== null) {
        text += source.slice(at, image.end + 1);
        at = image.end + 1;
        continue;
      }
    }
    if (char === '[') {
      const shape = linkShapeAt(source, at);
      if (shape !== null) {
        const label = source.slice(at + 1, shape.close);
        const url = httpsUrl(source.slice(shape.close + 2, shape.end));
        if (url !== null && label.trim() !== '') {
          flush();
          spans.push({ kind: 'link', text: label, url });
        } else {
          text += source.slice(at, shape.end + 1);
        }
        at = shape.end + 1;
        continue;
      }
    }
    text += char;
    at += 1;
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
  // The page's own title is the h1, and the text's shallowest heading is the next level down, so no level is skipped.
  const shallowest = Math.min(
    ...blocks.flatMap((block) => (block.kind === 'heading' ? [block.level] : [])),
  );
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
    if (block.kind === 'heading') {
      const level = String(block.level - shallowest + 2);
      out.push(`<h${level}>${inner}</h${level}>`);
    } else out.push(`<p>${inner}</p>`);
  }
  flush();
  return out.join('\n');
}

function shell(title: string, main: string, head = ''): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${head}<link rel="stylesheet" href="/site.css">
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
export function renderPage(text: { title: string; bodyMd: string; version?: string }): string {
  // The version line is how deploy.sh knows which published text the page shows (it compares it with the database).
  const head =
    text.version === undefined
      ? ''
      : `<meta name="cousj-legal-version" content="${escapeHtml(text.version)}">\n`;
  return shell(
    `${text.title} · CoUSJ`,
    `<h1>${escapeHtml(text.title)}</h1>\n${blocksHtml(readBlocks(text.bodyMd))}`,
    head,
  );
}

/** The address the latest privacy notice gives for requests about data (the page shows the same one, never its own). */
export function contactAddress(noticeMd: string): string {
  const found =
    /^- Contact for questions and requests about your data: ([^\s@]+@[^\s@]*[^\s@.])\.?$/mu.exec(
      noticeMd,
    )?.[1];
  if (found === undefined) throw new Error('the privacy notice gives no address for requests');
  return found;
}

// Only what the published notice already says: no new promise (the PC manager's decision for the student, 26 Dec 2026).
const DELETE_PAGE = (address: string): string => `CoUSJ is a carpool app for the USJ community. This is the competition version: a student project, meant to hold invented data only.

## In the app

Open Profile, Privacy centre, "Delete my account". You may be asked to sign in again to confirm. It cannot be undone.

## If you no longer have the app

If you no longer have the app, install it again, sign in with your USJ account and delete your account there.

If you cannot, write to ${address}. We first check who you are with your USJ sign-in.

## When

Your account is deleted within 10 days of your request, and never before the seventh day. Three things can make it later than the tenth day, only until they end: a trip in progress, a seat of yours that is under a disagreement staff have not decided, and a late arrival or no-show that you or the other person can still contest.

## What is deleted

Your account and sign-in, your profile, your saved home point, your blocks, push addresses, notifications, the messages you sent (a copy attached to a report stays with the report), your records of cancellations, no-shows and late arrivals, and the sign-in service's own log entries about you. The exact points of your own trips and of your ride requests are removed.

## What stays

Finished trips and bookings, without your name, for up to 12 months; reports and disagreements involving you, for staff, without your name on the record (a copy of what was filed, with names as filed, stays inside a report until 12 months after it is closed); moderators' decisions; your consent records, without your name, for 12 months; and records of who did what, which hold only a number. If a report about you is still open, a suspension is still running or you are banned, we keep a one-way code, with no name and no e-mail, so a new account cannot start while it stands. Copies in backups are replaced as the privacy notice says.

The full text is in the privacy notice on this site.
`;

/** The account-deletion page (08 §20.11): written outside www/ until the Play listing starts. */
export function renderDeletePage(address: string): string {
  return renderPage({ title: 'Delete your account', bodyMd: DELETE_PAGE(address) });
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
  const address = contactAddress(texts.get('privacy_notice')?.bodyMd ?? '');
  for (const frame of FRAME_PAGES) files.set(frame.path, renderDeletePage(address));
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
