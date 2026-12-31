// The edge rules of design 01 §7.2 and 06 §6.2 that infra/caddy/Caddyfile.tmpl must keep (B16a). Caddy itself
// validates the syntax (`caddy validate`, run in the PR); these tests pin what a later edit must not lose.
import { describe, expect, it } from 'vitest';
import { services } from './compose-guard.ts';
import { read, walk } from './lib/repo.ts';

const caddyfile = read('infra/caddy/Caddyfile.tmpl');
const idpOn = read('infra/caddy/sites/idp.on.caddy');
const idpOff = read('infra/caddy/sites/idp.off.caddy');
// Every file the edge imports from infra/caddy/sites (mounted at /etc/caddy/sites): idp.*.caddy and, since
// B18b part 3, console.caddy, the console site body that tools/checks/console-site.test.ts pins.
const sites = walk('infra/caddy/sites').filter((path) => path.endsWith('.caddy'));
const code = (text: string): string =>
  text
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');

/** The body of the site block that opens with `label.{$PUBLIC_BASE_DOMAIN} {`. */
function site(text: string, label: string): string {
  const open = `${label}.{$PUBLIC_BASE_DOMAIN} {`;
  const start = text.indexOf(open);
  if (start < 0) return '';
  let depth = 0;
  for (let index = start + open.length - 1; index < text.length; index += 1) {
    if (text[index] === '{') depth += 1;
    if (text[index] === '}') depth -= 1;
    if (depth === 0) return text.slice(start, index + 1);
  }
  return '';
}

describe('global options (01 §7.2)', () => {
  const global = code(caddyfile).slice(0, code(caddyfile).indexOf('(headers)'));

  it('trusts no proxy but the configured ones, reads X-Forwarded-For strictly, and has no admin API', () => {
    expect(global).toContain('trusted_proxies_strict');
    expect(global).toContain('client_ip_headers X-Forwarded-For');
    expect(global).toContain('admin off');
  });

  it('closes slow headers and bodies, and serves no HTTP/3 (08 PT-EDGE-01; 01 §7.4)', () => {
    expect(global).toMatch(/read_header \d+s/);
    expect(global).toMatch(/read_body \d+s/);
    expect(global).toContain('protocols h1 h2');
  });
});

describe('the trusted-proxies line exists only when a proxy is named (01 §7.2, client-IP chain)', () => {
  const global = code(caddyfile).slice(0, code(caddyfile).indexOf('(headers)'));
  const none = read('infra/caddy/sites/trusted-proxies.caddy');
  const named = read('infra/caddy/sites/trusted-proxies-on.caddy');
  const compose = read('infra/compose/docker-compose.cousj.yml');
  const caddy = compose.slice(compose.indexOf('\n  caddy:'), compose.indexOf('\n  keycloak:'));

  it('has no trusted_proxies line of its own: the Caddyfile imports it from a file inside `servers`', () => {
    expect(global).not.toMatch(/^\s*trusted_proxies\s/m);
    expect(global).toMatch(
      /servers \{[^}]*^\s*import sites\/trusted-proxies\{\$CADDY_TRUSTED_PROXIES\}\.caddy$/ms,
    );
  });

  it('imports nothing when no proxy is named, and the named list when one is', () => {
    expect(code(none).trim()).toBe('');
    expect(code(named).trim()).toBe('trusted_proxies static {$TRUSTED_PROXY_CIDRS}');
  });

  it('is switched on by compose only when TRUSTED_PROXY_CIDRS is not empty', () => {
    expect(caddy).toContain('      CADDY_TRUSTED_PROXIES: ${TRUSTED_PROXY_CIDRS:+-on}\n');
    expect(caddy).toContain('      TRUSTED_PROXY_CIDRS: ${TRUSTED_PROXY_CIDRS:-}\n');
  });

  it('is a derived name: empty in the example and in the staging values, since compose ignores a typed one', () => {
    expect(read('infra/compose/.env.example')).toMatch(/^CADDY_TRUSTED_PROXIES=$/m);
    expect(read('infra/compose/staging.plain.env')).toMatch(/^CADDY_TRUSTED_PROXIES=$/m);
  });
});

describe('the TLS mode: ACME by default, STI certificates, or plain HTTP behind the WAF (01 §7.4)', () => {
  const body = code(caddyfile);
  const global = body.slice(0, body.indexOf('(headers)'));
  const compose = read('infra/compose/docker-compose.cousj.yml');
  const caddy = compose.slice(compose.indexOf('\n  caddy:'), compose.indexOf('\n  keycloak:'));
  const siteFiles = (name: string): string => code(read(`infra/caddy/sites/${name}.caddy`)).trim();

  it('opens every site with the scheme the mode derives, empty (so ACME HTTPS) unless plain HTTP', () => {
    for (const label of ['api', 'console', 'tiles', 'www']) {
      expect(body).toContain(`\n{$EDGE_SITE_SCHEME}${label}.{$PUBLIC_BASE_DOMAIN} {`);
    }
    expect(code(idpOn)).toContain('{$EDGE_SITE_SCHEME}idp.{$PUBLIC_BASE_DOMAIN} {');
  });

  it('gives every site the tls snippet, and never writes a tls line, a scheme or a certificate path itself', () => {
    for (const label of ['api', 'console', 'tiles', 'www']) {
      expect(site(body, label)).toMatch(/^\s*import edge_tls$/m);
    }
    expect(site(code(idpOn), 'idp')).toMatch(/^\s*import edge_tls$/m);
    expect(body).toMatch(/\(edge_tls\) \{\s*import sites\/tls-\{\$EDGE_TLS_MODE\}\.caddy\s*\}/);
    expect(body).not.toMatch(/^\s*tls\s/m);
    expect(body).not.toMatch(/^\s*(?:auto_https|https?:\/\/)/m);
    expect(body).not.toContain('/certs/');
  });

  it('picks the global options of the mode inside the options block', () => {
    expect(global).toMatch(/^\s*import sites\/global-\{\$EDGE_TLS_MODE\}\.caddy$/m);
  });

  it('the acme mode is today: no tls line, no global option', () => {
    expect(siteFiles('tls-acme')).toBe('');
    expect(siteFiles('global-acme')).toBe('');
  });

  it('the files mode serves STI certificates from /certs, read-only, with no ACME', () => {
    expect(siteFiles('tls-files')).toBe('tls /certs/fullchain.pem /certs/privkey.pem');
    expect(siteFiles('global-files')).toBe('');
    expect(caddy).toContain('      - ${COUSJ_DATA_DIR:?}/certs:/certs:ro\n');
  });

  it('the http mode turns automatic HTTPS off and gives the sites no tls line', () => {
    expect(siteFiles('tls-http')).toBe('');
    expect(siteFiles('global-http')).toBe('auto_https off');
  });

  it('has a file for each mode and no other, so a mistyped mode stops Caddy at start', () => {
    const modes = (prefix: string): string[] =>
      sites
        .map((path) => new RegExp(`/${prefix}-(\\w+)\\.caddy$`).exec(path)?.[1])
        .filter((mode): mode is string => mode !== undefined)
        .sort();
    expect(modes('tls')).toEqual(['acme', 'files', 'http']);
    expect(modes('global')).toEqual(['acme', 'files', 'http']);
  });

  it('is told its mode by compose, which defaults to acme, and the scheme comes from the host script', () => {
    expect(caddy).toContain('      EDGE_TLS_MODE: ${EDGE_TLS_MODE:-acme}\n');
    expect(caddy).toContain('      EDGE_SITE_SCHEME: ${EDGE_SITE_SCHEME:-}\n');
  });

  it('binds the public ports to the named address, all addresses by default', () => {
    expect(caddy).toContain('      - ${EDGE_BIND_ADDRESS:-0.0.0.0}:80:80\n');
    expect(caddy).toContain('      - ${EDGE_BIND_ADDRESS:-0.0.0.0}:443:443\n');
  });

  it('commits no certificate or key: they are files the operator supplies', () => {
    const found = walk('infra').filter((path) => /\.(pem|key|crt|cer|p12|pfx)$/i.test(path));
    expect(found).toEqual([]);
  });

  it('keeps the names in the example, empty, and derived ones ignored', () => {
    for (const file of ['infra/compose/.env.example', 'infra/compose/staging.plain.env']) {
      for (const name of ['EDGE_TLS_MODE', 'EDGE_BIND_ADDRESS', 'EDGE_SITE_SCHEME']) {
        expect(read(file)).toMatch(new RegExp(`^${name}=$`, 'm'));
      }
    }
  });
});

/** Go's ReplaceAllString, which Caddy's regexp filter uses: every match, `${n}` naming a group. */
const goReplace = (text: string, pattern: string, replacement: string): string =>
  text.replace(new RegExp(pattern, 'g'), replacement.replace(/\$\{(\d)\}/g, '$$$1'));

describe('the access log keeps no personal data (01 §7.2, AR-7)', () => {
  const log = code(caddyfile).slice(code(caddyfile).indexOf('(access_log)'));

  it.each([
    'request>remote_ip ip_mask 16 32',
    'request>client_ip ip_mask 16 32',
    'request>headers>Authorization delete',
    'request>headers>Apikey delete',
    'request>headers>Cookie delete',
    'request>headers>X-Ops-Token delete',
    'request>headers>X-Request-Id delete',
    'resp_headers>Set-Cookie delete',
  ])('%s', (rule) => {
    expect(log).toContain(rule);
  });

  it('drops the whole query string (OAuth codes, the Realtime apikey, coordinates)', () => {
    // Caddy's `query { delete * }` deletes only a parameter literally named "*" (caddy v2.11.9,
    // modules/logging/filters.go), so a query filter is refused and the regexp filter is applied here.
    expect(log).not.toMatch(/request>uri query/);
    const rule = /request>uri regexp (\S+) (\S+)/.exec(log);
    expect(rule).not.toBeNull();
    const [, pattern, replacement] = rule ?? ['', '', ''];
    for (const uri of [
      '/auth/v1/callback?code=c0de&state=st4te',
      '/realtime/v1/websocket?apikey=k3y&vsn=1.0.0',
      '/rest/v1/trips?select=*&lat=33.9',
    ]) {
      const logged = goReplace(uri, pattern, replacement);
      expect(logged).not.toMatch(/c0de|st4te|k3y|33\.9|=/);
      expect(logged.startsWith(uri.split('?')[0] ?? '')).toBe(true);
    }
  });

  it('keeps no photo object name, and no signed link, of the avatars bucket (review-log X1-15)', () => {
    const rule = /request>uri regexp (\S+) (\S+)/.exec(log);
    const [, pattern, replacement] = rule ?? ['', '', ''];
    const object = '5b000000-0000-4000-8000-000000000001/0a000000-0000-4000-8000-000000000002.jpg';
    for (const uri of [
      `/storage/v1/object/sign/avatars/${object}?token=s1gned`,
      `/storage/v1/object/avatars/${object}`,
      `/storage/v1/render/image/sign/avatars/${object}?token=s1gned`,
    ]) {
      const logged = goReplace(uri, pattern, replacement);
      expect(logged).not.toMatch(/5b000000|0a000000|s1gned|\.jpg/);
      expect(logged).toContain('/avatars/redacted');
    }
  });

  it('drops the redirect target, which can carry the sign-in code', () => {
    expect(log).toContain('resp_headers>Location delete');
  });

  it("filters Caddy's own log (errors carry the whole request) with the same rules", () => {
    const rules = (block: string): string[] =>
      [...block.matchAll(/^\s*((?:request|resp_headers)>\S+ .+)$/gm)]
        .map((m) => (m[1] ?? '').trim())
        .sort();
    const global = code(caddyfile).slice(0, code(caddyfile).indexOf('(headers)'));
    expect(global).toMatch(/log default \{\s*output stderr\s*format filter \{/);
    expect(rules(global)).toEqual(rules(log.slice(0, log.indexOf('\n}'))));
    expect(rules(global).length).toBeGreaterThan(10);
  });

  it.each(['Proxy-Authorization', 'Referer'])('drops the %s request header', (name) => {
    expect(log).toContain(`request>headers>${name} delete`);
  });

  it('is used by every site', () => {
    for (const label of ['api', 'console', 'tiles', 'www']) {
      expect(site(code(caddyfile), label)).toContain('import access_log');
    }
    expect(site(code(idpOn), 'idp')).toContain('import access_log');
  });
});

describe('the api site (01 §7.2)', () => {
  const api = site(code(caddyfile), 'api');

  it('sends the security headers', () => {
    expect(api).toContain('import headers');
    expect(code(caddyfile)).toContain(
      'Strict-Transport-Security "max-age=31536000; includeSubDomains"',
    );
    expect(code(caddyfile)).toContain('-Server');
  });

  it("serves only the API's own prefixes and answers 404 to everything else (Studio, /pg, /analytics)", () => {
    expect(api).toContain(
      '@api path /auth/v1/* /rest/v1/* /realtime/v1/* /storage/v1/* /functions/v1/*',
    );
    expect(api).toMatch(/handle \{\s*respond 404\s*\}/);
    expect(api).not.toMatch(/\/pg|\/analytics|studio/);
  });

  it('writes Sb-Forwarded-For itself on every proxied request (client-IP chain, PT-RATE-05)', () => {
    // Each proxy block up to its own closing brace (two tabs deep in its handle block).
    const proxies = api
      .split('reverse_proxy api-gw:8000 {')
      .slice(1)
      .map((block) => block.slice(0, block.indexOf('\n\t\t}')));
    expect(proxies).toHaveLength(2);
    for (const proxy of proxies) expect(proxy).toContain('header_up Sb-Forwarded-For {client_ip}');
  });

  it("gives every call its own request id: the client's is replaced upstream, the answer carries it, the log holds it (08 §15.6)", () => {
    const proxies = api
      .split('reverse_proxy api-gw:8000 {')
      .slice(1)
      .map((block) => block.slice(0, block.indexOf('\n\t\t}')));
    // Set, never added: whatever X-Request-Id a client sent never reaches the upstream.
    for (const proxy of proxies)
      expect(proxy).toContain('header_up X-Request-Id {http.request.uuid}');
    for (const proxy of proxies) expect(proxy).not.toMatch(/header_up \+X-Request-Id/);
    // The upstream's own answer header is dropped, so the answer holds the one id of the site's header.
    for (const proxy of proxies) expect(proxy).toContain('header_down -X-Request-Id');
    // On every answer of the site (the limiter's 429 and the 404 too), whatever the upstream wrote; a browser
    // (the console) may read it.
    // The block's exact body: a delete or a `defer` added to it would lose the id on the limiter's 429 and a 502.
    expect(api).toContain(
      '\n\theader {\n\t\tX-Request-Id {http.request.uuid}\n\t\t+Access-Control-Expose-Headers "X-Request-Id"\n\t}\n',
    );
    // log_append at the site, so every route is logged with its id; no later rule undoes a header.
    expect(api).not.toMatch(
      /header_up -X-Request-Id|header_up \?X-Request-Id|header \+X-Request-Id/,
    );
    expect(api).toContain('+Access-Control-Expose-Headers "X-Request-Id"');
    expect(api).toContain('log_append request_id {http.request.uuid}');
  });

  it("lets a browser read the API from the console's origin only (ASVS 3.4.2; the web scan of 31 Dec)", () => {
    expect(api).toContain(
      '\n\t@foreign_origin {\n\t\theader Origin *\n\t\tnot header Origin https://console.{$PUBLIC_BASE_DOMAIN}\n\t}\n',
    );
    expect(api).toContain('\n\theader @foreign_origin -Access-Control-Allow-Origin\n');
    expect(api).toContain('\n\theader @foreign_origin -Access-Control-Allow-Credentials\n');
  });

  it('limits auth, realtime and every API call per full client address', () => {
    expect(api).toContain('events {$EDGE_RATE_AUTH_PER_MIN}');
    expect(api).toContain('events {$EDGE_RATE_REALTIME_PER_MIN}');
    expect(api).toContain('events {$EDGE_RATE_API_PER_MIN}');
    expect(api.match(/key \{client_ip\}/g)).toHaveLength(3);
  });

  it('caps bodies at 6 MB, and JSON calls at 64 KiB except the photo upload', () => {
    expect(api).toMatch(/request_body \{\s*max_size 6MB\s*\}/);
    expect(api).toMatch(/not path \/functions\/v1\/media-upload/);
    expect(api).toMatch(/request_body @json_calls \{\s*max_size 64KiB\s*\}/);
  });

  it('answers the keyless /healthz from Auth health, uncached (01 §7.2)', () => {
    expect(api).toMatch(/@healthz \{\s*path \/healthz\s*method GET HEAD\s*\}/);
    expect(api).toContain('rewrite * /auth/v1/health');
    expect(api).toContain('header_up apikey {$SUPABASE_PUBLISHABLE_KEY}');
    expect(api).toContain('header_down Cache-Control "no-store"');
  });
});

describe('the console site (06 §6.2)', () => {
  const console = site(code(caddyfile), 'console');

  it('imports the shared site body with the API and tiles origins as its arguments (B18b part 3; S0-138)', () => {
    // One body for staging, production and the local prod-like run, so their headers never drift.
    expect(console).toMatch(
      /^\s*import sites\/console\.caddy https:\/\/api\.\{\$PUBLIC_BASE_DOMAIN\} https:\/\/tiles\.\{\$PUBLIC_BASE_DOMAIN\}$/m,
    );
    expect(code(read('infra/caddy/sites/console.caddy'))).not.toMatch(/\{args\[[2-9]/);
  });

  it('adds nothing of its own but the access log: no second header, root or file server', () => {
    expect(console).not.toMatch(/header|Content-Security-Policy|root|file_server|templates/);
    expect(console.split('\n').filter((line) => /^\s*import /.test(line))).toHaveLength(3);
  });

  it('keeps upgrade-insecure-requests: the edge container is never given CSP_UPGRADE (06 §6.2)', () => {
    // CSP_UPGRADE is set to empty only for plain-HTTP localhost (console-local.Caddyfile); an empty value
    // in the edge's environment would drop the upgrade, so the name must never reach it.
    const compose = read('infra/compose/docker-compose.cousj.yml');
    const caddy = compose.slice(compose.indexOf('\n  caddy:'), compose.indexOf('\n  keycloak:'));
    expect(compose).not.toContain('CSP_UPGRADE');
    expect(caddy).not.toContain('env_file');
  });
});

describe('the identity provider site (01 §7.1, §7.2; 08 §5.1)', () => {
  it('exists only when CADDY_IDP_SITE is on, and hides the admin console and the master realm', () => {
    expect(code(caddyfile)).toContain('import sites/idp.{$CADDY_IDP_SITE}.caddy');
    expect(code(idpOff).trim()).toBe('');
    const idp = site(code(idpOn), 'idp');
    expect(idp).toContain('@admin path /admin /admin/* /realms/master /realms/master/*');
    expect(idp).toContain('respond @admin 404');
    // Sign-in pages are limited per client IP at the edge too (Keycloak's brute-force lock is per user);
    // GoTrue's own calls from the private network share no bucket with them.
    expect(idp).toMatch(
      /rate_limit \{\s*zone idp \{\s*match \{\s*path \/realms\/usj-dev\/protocol\/openid-connect\/auth \/realms\/usj-dev\/login-actions\/\*\s*not remote_ip private_ranges\s*\}\s*key \{client_ip\}\s*events \{\$EDGE_RATE_AUTH_PER_MIN\}\s*window 1m/,
    );
    expect(idp).toContain('import headers');
  });
});

describe('the Caddy container gets every name the Caddyfile reads', () => {
  it('reads its sites from infra/caddy/sites, the folder compose mounts', () => {
    expect(sites).toEqual(
      expect.arrayContaining([
        'infra/caddy/sites/console.caddy',
        'infra/caddy/sites/idp.off.caddy',
        'infra/caddy/sites/idp.on.caddy',
        'infra/caddy/sites/trusted-proxies-on.caddy',
        'infra/caddy/sites/trusted-proxies.caddy',
        'infra/caddy/sites/tls-acme.caddy',
        'infra/caddy/sites/tls-files.caddy',
        'infra/caddy/sites/tls-http.caddy',
        'infra/caddy/sites/global-http.caddy',
      ]),
    );
    expect(read('infra/compose/docker-compose.cousj.yml')).toContain(
      '- ../caddy/sites:/etc/caddy/sites:ro',
    );
  });

  it('lists each {$NAME} in its compose environment (CSP_UPGRADE is local only, above)', () => {
    const text = [caddyfile, ...sites.map((path) => read(path))].join('\n');
    const names = new Set(
      [...code(text).matchAll(/\{\$([A-Z][A-Z0-9_]*)/g)]
        .map((match) => match[1])
        .filter((name) => name !== 'CSP_UPGRADE'),
    );
    const compose = read('infra/compose/docker-compose.cousj.yml');
    const caddy = compose.slice(compose.indexOf('\n  caddy:'), compose.indexOf('\n  keycloak:'));
    expect(services(compose).has('caddy')).toBe(true);
    for (const name of names) expect(caddy).toContain(`      ${String(name)}: `);
  });
});

describe('the www site (01 §7.1; B43)', () => {
  const www = site(code(caddyfile), 'www');

  it('serves the static folder and nothing else', () => {
    expect(www).toMatch(/^\s*root \* \/srv\/www$/m);
    expect(www).toMatch(/^\s*file_server$/m);
    expect(www).not.toMatch(/reverse_proxy|templates|browse|php_fastcgi|handle|rewrite|redir/);
  });

  it('keeps the shared headers and the access log', () => {
    expect(www).toContain('import headers');
    expect(www).toContain('import access_log');
  });

  it('sends a content policy that allows its own style sheet and nothing else', () => {
    // The pages hold text, one same-origin style sheet and links: no script, frame, form, image or font. A page
    // that gained any of them (tools/www/build.test.ts forbids it) would also be refused here by the browser.
    const policy =
      "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
    expect(www).toContain(`header Content-Security-Policy "${policy}"`);
    expect(www.match(/Content-Security-Policy/g)).toHaveLength(1);
    expect(policy).not.toMatch(/unsafe-|\*|data:|http/);
  });
});

describe('the word filter cannot be rolled back from the URL (08 §9.4; B39)', () => {
  const api = site(code(caddyfile), 'api');

  // `handle` runs before a bare `respond` in Caddy's own directive order, wherever each is written, so the
  // refusal must be a `handle` of its own, before the one that proxies (review round 2).
  it('refuses any query string on send_message in a handle block ahead of the API proxy', () => {
    expect(api).toMatch(
      /@send_query \{\s*path \/rest\/v1\/rpc\/send_message\* \/rest\/v1\/rpc\/create_ride_request\* \/rest\/v1\/rpc\/create_invite\*\s*expression \{query\} != ""\s*\}/,
    );
    expect(api).toMatch(/^\s*handle @send_query \{\s*respond 400\s*\}/m);
    expect(api.indexOf('handle @send_query')).toBeLessThan(api.indexOf('handle @api'));
  });

  // PostgREST cannot write this function's answer as GeoJSON and fails after it ran, however the type is spelt;
  // with two Accept headers it takes the first and the database sees the last (targeted check).
  it('overwrites the Accept header of send_message and of the two calls with a note', () => {
    expect(api).toMatch(
      /^\s*@filtered path \/rest\/v1\/rpc\/send_message\* \/rest\/v1\/rpc\/create_ride_request\* \/rest\/v1\/rpc\/create_invite\*$/m,
    );
    expect(api).toMatch(/^\s*request_header @filtered Accept application\/json$/m);
  });
});
