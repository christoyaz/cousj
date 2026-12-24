// The console's Caddy site (design 06 §6.2, R-7; B18b): infra/caddy/sites/console.caddy holds the site body that
// staging (infra/caddy/Caddyfile.tmpl, B16a) and the local prod-like run (infra/caddy/console-local.Caddyfile,
// :8088, the console-e2e run) both import, with the API origin as its one argument, so the two never drift. These tests pin what an edit must not lose;
// the Playwright header spec (apps/console/e2e, B18b part 3b) checks the headers Caddy really sends.
import { describe, expect, it } from 'vitest';
import { read } from './lib/repo.ts';

const indexHtml = read('apps/console/index.html');

const code = (text: string): string =>
  text
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');

const site = code(read('infra/caddy/sites/console.caddy'));
const local = code(read('infra/caddy/console-local.Caddyfile'));
const csp = /Content-Security-Policy "([^"]*)"/.exec(site)?.[1] ?? '';
const directive = (name: string): string =>
  csp
    .split(';')
    .map((part) => part.trim())
    .find((part) => part === name || part.startsWith(`${name} `)) ?? '';

describe('the console CSP (06 §6.2, R-7)', () => {
  it('has one, with neither unsafe-inline nor unsafe-eval in any directive', () => {
    expect(csp).not.toBe('');
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|unsafe-hashes|strict-dynamic/);
  });

  it.each([
    ['default-src', "default-src 'none'"],
    ['script-src', "script-src 'self'"],
    ['style-src', "style-src 'self' 'nonce-{http.request.uuid}'"],
    ['img-src', "img-src 'self' data: {args[0]} {args[1]}"],
    ['font-src', "font-src 'self'"],
    ['connect-src', 'connect-src {args[0]} {args[1]}'],
    ['base-uri', "base-uri 'none'"],
    ['form-action', "form-action 'self'"],
    ['frame-ancestors', "frame-ancestors 'none'"],
    ['object-src', "object-src 'none'"],
  ])('%s is exactly as 06 §6.2 writes it', (name, expected) => {
    expect(directive(name)).toBe(expected);
  });

  it('lets nothing connect but the API and our own tiles host: no wss://, no third party (06 §6.2, RQ-6)', () => {
    expect(csp).not.toContain('wss:');
    expect(directive('connect-src').split(/\s+/)).toEqual([
      'connect-src',
      '{args[0]}',
      '{args[1]}',
    ]);
    expect(csp).not.toContain('openfreemap');
  });

  it('upgrades insecure requests unless CSP_UPGRADE is set (to empty, on plain-HTTP localhost only)', () => {
    expect(csp.trim().endsWith('{$CSP_UPGRADE:upgrade-insecure-requests}')).toBe(true);
  });
});

describe('the other console headers (06 §6.2)', () => {
  it.each([
    'Strict-Transport-Security "max-age=31536000; includeSubDomains"',
    'X-Content-Type-Options "nosniff"',
    'Referrer-Policy "no-referrer"',
    'Cross-Origin-Opener-Policy "same-origin"',
    'Cross-Origin-Resource-Policy "same-origin"',
    'X-Robots-Tag "noindex, nofollow"',
    '-Server',
  ])('%s', (header) => {
    expect(site).toContain(header);
  });

  it('renders the nonce only into index.html, which is never cached; hashed assets are', () => {
    expect(site).toMatch(/@html path \/index\.html/);
    expect(site).toMatch(
      /header \{\s*Cache-Control "no-store"\s*match \{\s*header Content-Type text\/html\*\s*\}\s*\}/,
    );
    expect(site).toContain('templates @html');
    expect(site).toContain('header /assets/* Cache-Control "public, max-age=31536000, immutable"');
    expect(site).toContain('try_files {path} /index.html');
  });
});

describe('the local prod-like site (06 §7.1)', () => {
  it('serves the shared site body on :8088, with no admin API', () => {
    expect(local).toMatch(/^\s*admin off$/m);
    expect(local).toMatch(/^:8088 \{/m);
    expect(local).toContain('import sites/console.caddy {$API_ORIGIN} {$API_ORIGIN}');
  });
});

describe('the hosts that serve the console', () => {
  it('name their own tiles host as the second argument (S0-138)', () => {
    expect(code(read('infra/caddy/Caddyfile.tmpl'))).toContain(
      'import sites/console.caddy https://api.{$PUBLIC_BASE_DOMAIN} https://tiles.{$PUBLIC_BASE_DOMAIN}',
    );
  });
});

describe("the host's runtime config, /config.js (06 §7.2; B18c)", () => {
  it('is never cached, so a deploy that changes a value is seen at once', () => {
    expect(site).toMatch(/@config path \/config\.js/);
    expect(site).toMatch(/header @config Cache-Control "no-store"/);
  });

  it('is loaded by index.html as an external classic script before the app, with no inline script', () => {
    const tags = [...indexHtml.matchAll(/<script\b[^>]*>/g)].map((match) => match[0]);
    expect(tags).toHaveLength(2);
    expect(tags[0]).toBe('<script src="/config.js">');
    expect(tags[1]).toContain('type="module"');
    expect(indexHtml).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
  });

  it('ships as an empty stub that holds no value (the host overwrites it at deploy)', () => {
    const stub = read('apps/console/public/config.js')
      .split('\n')
      .filter((line) => !/^\s*\/\//.test(line))
      .join('\n');
    expect(stub.trim()).toBe('');
  });
});
