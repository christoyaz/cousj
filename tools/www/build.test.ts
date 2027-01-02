// The public pages of B43 (design 01 §7.1, 08 §20.8, §20.11): the privacy notice and the charter as static pages
// on www.<domain>, word for word what the app publishes (the latest `publish_legal_document` text in the
// migrations). A changed published text turns these tests red until `pnpm www:gen` is run and the diff is read.
// The account-deletion page is NOT reachable: its wording is decided (PC manager for the student, Sat 26 Dec 2026),
// but it is published only with the Play listing, so it stays outside the folder a deploy copies. Checks are by content, not by trusting the generator.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FRAME_PAGES,
  PAGES,
  contactAddress,
  generatedFiles,
  noticeParagraph,
  renderIndex,
  renderPage,
  siteCss,
  publishedTexts,
} from './build.ts';

const ROOT = join(import.meta.dirname, '../..');
const WWW = join(ROOT, 'www');
const MIGRATIONS = join(ROOT, 'supabase/migrations');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

/** What a reader sees of a page's <main>: tags removed, entities decoded, whitespace folded. */
function visibleText(html: string): string {
  const main = /<main>([\s\S]*)<\/main>/u.exec(html)?.[1] ?? '';
  return main
    .replace(/<\/?(?:strong|a)\b[^>]*>/gu, '')
    .replace(/<[^>]*>/gu, ' ')
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&amp;/gu, '&')
    .replace(/\s+/gu, ' ')
    .trim();
}

/** The published Markdown as a reader would read it: markers dropped, a link as its words. */
function plainWords(bodyMd: string): string {
  return bodyMd
    .replace(/^#{1,3}[ \t]+/gmu, '')
    .replace(/^[-*][ \t]+/gmu, '')
    .replace(/\*\*/gu, '')
    .replace(/\[([^\]]+)\]\(https:\/\/[^)\s]+\)/gu, '$1')
    .replace(/\s+/gu, ' ')
    .trim();
}

const published = publishedTexts(MIGRATIONS);

describe('the published texts the pages follow', () => {
  it('finds the latest privacy notice and charter in the migrations', () => {
    expect(published.get('privacy_notice')?.version).toMatch(/^privacy@v\d+$/u);
    expect(published.get('charter')?.version).toMatch(/^charter@v\d+$/u);
    expect(published.get('privacy_notice')?.bodyMd.length).toBeGreaterThan(500);
    expect(published.get('charter')?.bodyMd.length).toBeGreaterThan(500);
  });
});

// The extraction above reads the usual form of a publication. Any other way a text could reach the database (named
// arguments, a space before the bracket, a direct insert, a comment that confuses a reader) is caught here instead:
// a migration that mentions the legal texts and is not on this list stops the build until someone has read it and
// either taught tools/www/build.ts its form or added it here (then run `pnpm www:gen`).
const MIGRATIONS_ABOUT_LEGAL_TEXTS = [
  '20261113090000_b11a_member_tables.sql',
  '20261128090000_b24a_first_run.sql',
  '20261128100000_b24b_account_state.sql',
  '20261223135000_b45_reference_data.sql',
  '20261223137000_b45_demo_legal_texts.sql',
  '20261224205000_b43_demo_privacy_v2.sql',
  '20261225347100_b43_demo_privacy_v3.sql',
  '20261225355100_b43_demo_privacy_v4.sql',
  '20261225368800_b43_demo_privacy_v5.sql',
  '20261225369100_b43_demo_privacy_v6.sql',
];

describe('the copy kept with the security documents', () => {
  it('is the published privacy notice, word for word', () => {
    const copy = readFileSync(join(ROOT, 'docs/sd/published/privacy-v6.md'), 'utf8');
    expect(copy).toBe(published.get('privacy_notice')?.bodyMd);
  });
});

describe('the demo seed', () => {
  // A demo member has accepted the texts that are current, not an earlier version.
  it.each(['privacy_notice', 'charter'])('records consent to the current %s', (kind) => {
    const seed = readFileSync(join(ROOT, 'tools/seed/seed.ts'), 'utf8');
    expect(seed).toContain(`lit('${published.get(kind)?.version ?? 'none'}')`);
  });
});

describe('no unread migration touches the legal texts', () => {
  it('lists exactly the migrations that mention them', () => {
    const mentioning = readdirSync(MIGRATIONS)
      .filter((name) => name.endsWith('.sql'))
      .filter((name) =>
        /publish_legal_document|legal_documents/iu.test(readFileSync(join(MIGRATIONS, name), 'utf8')),
      )
      .sort();
    expect(mentioning).toEqual(MIGRATIONS_ABOUT_LEGAL_TEXTS);
  });
});

describe('www/ holds exactly the public pages', () => {
  it('has the index, the style sheet, the privacy notice and the charter and nothing else', () => {
    const found = files(WWW)
      .map((file) => relative(WWW, file).split('\\').join('/'))
      .sort();
    expect(found).toEqual(['charter/index.html', 'index.html', 'privacy/index.html', 'site.css']);
  });

  it.each(PAGES)('$path is the generator output for the latest published text', (page) => {
    const text = published.get(page.kind);
    expect(text).toBeDefined();
    const expected = renderPage({
      title: text?.title ?? '',
      bodyMd: text?.bodyMd ?? '',
      version: text?.version ?? '',
    });
    expect(readFileSync(join(WWW, page.path), 'utf8')).toBe(expected);
  });

  it.each(PAGES)('$path shows every word of the published text, in order, and no other', (page) => {
    const text = published.get(page.kind) ?? { title: '', bodyMd: '' };
    const html = readFileSync(join(WWW, page.path), 'utf8');
    expect(visibleText(html)).toBe(`${text.title} ${plainWords(text.bodyMd)}`);
  });

  it.each(PAGES)('$path names the version it was made from, for the deploy to compare', (page) => {
    // deploy.sh reads this line and installs the pages only while the database's latest published version of
    // each text is the one named here, so what is live stays when the database holds a newer text.
    const text = published.get(page.kind);
    const html = readFileSync(join(WWW, page.path), 'utf8');
    expect(text?.version).toMatch(/^[a-z0-9_]+@v[0-9]+$/);
    expect(html).toContain(`<meta name="cousj-legal-version" content="${text?.version ?? ''}">`);
    expect(html.match(/cousj-legal-version/g)).toHaveLength(1);
  });

  it('the index and the style sheet are the generator output', () => {
    expect(readFileSync(join(WWW, 'index.html'), 'utf8')).toBe(renderIndex());
    expect(readFileSync(join(WWW, 'site.css'), 'utf8')).toBe(siteCss());
  });

  it('the style sheet takes its colours from the design tokens, none of its own', () => {
    const css = readFileSync(join(WWW, 'site.css'), 'utf8');
    const tokens = readFileSync(join(ROOT, 'packages/design-tokens/dist/tokens.css'), 'utf8');
    for (const line of tokens.split('\n').filter((l) => /^\s+--[a-z0-9-]+: /u.test(l))) {
      expect(css).toContain(line);
    }
    const outsideRoot = css.replace(/:root \{[\s\S]*?\n\}/u, '');
    expect(outsideRoot).not.toMatch(/#[0-9a-fA-F]{3,8}\b/u);
    expect(outsideRoot).not.toMatch(/\b(?:margin|padding|border)-(?:left|right)\b/u);
  });
});

describe('a public page runs nothing and reaches nowhere else', () => {
  const pages = [...PAGES.map((page) => page.path), 'index.html'];
  it.each(pages)('%s has no script, frame, form, inline style or third-party request', (path) => {
    const html = readFileSync(join(WWW, path), 'utf8');
    expect(html).not.toMatch(
      /<script|<iframe|<form|<object|<embed|<img|<link rel="(?!stylesheet)/iu,
    );
    expect(html).not.toMatch(/\sstyle=|\son[a-z]+=/iu);
    // The only stylesheet is the site's own, by an absolute path on the same host.
    for (const match of html.matchAll(/<link [^>]*href="([^"]*)"/gu)) {
      expect(match[1]).toBe('/site.css');
    }
    // Every other address is a link the text itself carries, https only, and opens safely.
    for (const match of html.matchAll(/<a [^>]*>/gu)) {
      expect(match[0]).toMatch(/href="(?:\/(?:privacy|charter)\/|https:\/\/[^"\s]+)"/u);
      if (match[0].includes('https://')) expect(match[0]).toContain('rel="noopener noreferrer"');
    }
    expect(html).toMatch(/<html lang="en">/u);
    expect(html).toMatch(/<meta name="viewport" /u);
  });

  it('escapes a hostile text rather than running it', () => {
    const html = renderPage({
      title: 'T <b>',
      bodyMd:
        'A <script>alert(1)</script> [x](javascript:alert(1)) [y](https://a.example/p?q=1&r="2")\n\n- **b** <i>',
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toMatch(/href="javascript/u);
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('T &lt;b&gt;');
    expect(html).toContain('href="https://a.example/p?q=1&amp;r=%222%22"');
  });
});

describe("the account-deletion page is not reachable (published with the Play listing only)", () => {
  it('is not under www/, so a deploy never copies it and the site answers 404', () => {
    const all = files(WWW).join('\n');
    expect(all).not.toMatch(/delete/iu);
    for (const file of files(WWW)) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/delete-account/iu);
    }
  });

  it('keeps www-pending/ to the frames and nothing else', () => {
    const pending = files(join(ROOT, 'www-pending')).map((file) =>
      relative(ROOT, file).split('\\').join('/'),
    );
    expect(pending).toEqual(FRAME_PAGES.map((frame) => frame.path));
  });

  it('has its page outside www/, with the decided wording and the address the privacy notice gives', () => {
    expect(FRAME_PAGES).toEqual([{ path: 'www-pending/delete-account/index.html' }]);
    const frame = join(ROOT, FRAME_PAGES[0].path);
    expect(statSync(frame).isFile()).toBe(true);
    const html = readFileSync(frame, 'utf8');
    expect(html).toBe(generatedFiles(join(ROOT, 'supabase/migrations')).get(FRAME_PAGES[0].path));
    expect(visibleText(html)).toBe(
      [
        "Delete your account CoUSJ is a carpool app for the USJ community.",
        "This is the competition version:",
        "a student project, meant to hold invented data only, with test accounts.",
        "This text is a draft:",
        "USJ has not approved it.",
        "In the app Delete your account in Profile, Privacy centre, \"Delete my account\".",
        "You type your USJ e-mail address to confirm, and you may be asked to sign in again.",
        "It cannot be undone.",
        "If you no longer have the app If you no longer have the app, install it again, sign in and delete your account there.",
        "If you cannot, write to privacy@demo.usj.test.",
        "What happens What happens at once.",
        "You are signed out on every phone, and nothing new can be started from the account.",
        "Trips you offer that have not started are cancelled and the passengers are told, with no fee and no mark.",
        "Seats you booked that have not started are cancelled.",
        "Your ride requests, pins and weekly trips end.",
        "A trip you are on right now keeps going until it ends;",
        "if you drive it, you can finish it.",
        "When it is done.",
        "Your account is deleted within 10 days of your request, and never before the seventh day.",
        "The app shows the date.",
        "Three things can make it later than the tenth day, only until they end:",
        "a trip in progress, a seat of yours that is under a disagreement staff have not decided, and a late arrival or no-show that you or the other person can still contest.",
        "What is deleted, and what stays.",
        "Deleted:",
        "your account and sign-in, your profile (name, faculty, home campus), your saved home point (it goes the moment you ask, not at the end), your saved rides, with their places and times (they also go the moment you ask), your blocks, push addresses, notifications, the messages you sent (a copy attached to a report stays with the report), your records of cancellations, no-shows and late arrivals, and the sign-in service's own log entries about you; your cars are deleted too, when the deletion is completed.",
        "The exact points of your own trips and of your ride requests are removed.",
        "What stays:",
        "finished trips and bookings, without your name (the privacy notice says what happens to them after 12 months);",
        "reports and disagreements involving you, which stay for staff without your name on the record (a copy of what was filed, with names as filed, stays inside a report until it is deleted, 12 months after it is closed);",
        "moderators' decisions;",
        "your consent records, without your name, marked withdrawn, for 12 months as proof;",
        "ratings you gave or received, without your name;",
        "and records of who did what, which hold only a number that points to nobody.",
        "If a report about you is still open, a suspension is still running or you are banned, we keep a one-way code, with no name and no e-mail, so a new account cannot start while it stands.",
        "The code is removed within an hour after that.",
        "No e-mail is sent.",
        "Copies in backups are replaced as the privacy notice says.",
      ].join(' '),
    );
  });

  it('says what happens, when and what stays in the privacy notice\'s own words', () => {
    const notice = publishedTexts(join(ROOT, 'supabase/migrations')).get('privacy_notice');
    const page = visibleText(readFileSync(join(ROOT, FRAME_PAGES[0].path), 'utf8'));
    const words = (notice?.bodyMd ?? '').replaceAll('**', '').replace(/\s+/gu, ' ');
    for (const opening of ['What happens at once.', 'When it is done.']) {
      const paragraph = noticeParagraph(notice?.bodyMd ?? '', opening).replaceAll('**', '');
      expect(page).toContain(paragraph);
      expect(words).toContain(paragraph);
    }
    expect(() => noticeParagraph(notice?.bodyMd ?? '', 'No such paragraph')).toThrow(/no paragraph/u);
  });

  it('takes no address it cannot find: a notice without the contact line stops the build', () => {
    expect(() => contactAddress('A notice with no contact line.')).toThrow(/no address for requests/u);
  });
});
