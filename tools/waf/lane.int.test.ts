// The WAF lane, local (design 08 §25.4; B50a part 1): infra/waf's test WAF (Caddy with Coraza and the OWASP Core
// Rule Set) in front of the real edge configuration (infra/caddy/Caddyfile.tmpl), with a stand-in for the API
// behind it that answers every call and echoes the client address it was given. Run with `pnpm waf:test`
// (Docker). The hostnames are fictitious and travel in the Host header; only loopback ports are published.
import { execFileSync } from 'node:child_process';
import { request } from 'node:http';
import { createClient, getMyAccountState } from '@cousj/api-client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  ATTACK,
  CALLS,
  EXPORT_TOKEN,
  FAKE_TOKEN,
  LINK_NOTE,
  NOTE,
  PIN_LAT,
  PIN_LNG,
  type Call,
} from './corpus.ts';

const COMPOSE = ['compose', '-f', 'infra/waf/docker-compose.waf.yml', '--profile', 'waf'];
const ROOT = new URL('../..', import.meta.url).pathname;
const WAF_PORT = 18080;
const BLOCK_PAGE_PORT = 18081;

function docker(args: string[], env: Record<string, string> = {}): string {
  return execFileSync('docker', [...COMPOSE, ...args], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** WAF_SKIP_BUILD=1 reuses images already built (a machine whose builds need extra settings). */
function up(mode: 'DetectionOnly' | 'On', paranoia: '1' | '2' = '1'): void {
  const build = process.env['WAF_SKIP_BUILD'] === '1' ? [] : ['--build'];
  docker(['up', '-d', ...build, '--force-recreate', '--wait'], {
    WAF_ENGINE_MODE: mode,
    WAF_BLOCKING_PARANOIA: paranoia,
  });
}

interface Answer {
  status: number;
  type: string;
  body: string;
}

function send(call: Call, port = WAF_PORT): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = {
      host: `${call.host}.waf.test`,
      'user-agent': 'okhttp/4.12.0',
      accept: 'application/json',
      ...call.headers,
    };
    if (call.body !== undefined) headers['content-length'] = String(Buffer.byteLength(call.body));
    const req = request(
      { host: '127.0.0.1', port, method: call.method, path: call.path, headers },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (body += chunk));
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, type: res.headers['content-type'] ?? '', body });
        });
      },
    );
    req.on('error', reject);
    req.end(call.body);
  });
}

/** The CRS rule ids the WAF's audit log names, the scoring rules (949, 959, 980) aside. */
function matchedRules(): string[] {
  const ids = [...docker(['logs', '--no-log-prefix', 'waf']).matchAll(/"rules":\[([0-9,]*)\]/g)]
    .flatMap((m) => (m[1] ?? '').split(','))
    .filter((id) => id !== '' && !/^(949|959|980)/.test(id));
  return [...new Set(ids)].sort();
}

function allLogs(): string {
  const access = docker(['exec', '-T', 'edge', 'sh', '-c', 'cat /data/logs/access.log']);
  return `${docker(['logs', 'waf', 'edge'])}\n${access}`;
}

/** The app's own client, its requests sent to `port` with the API's host name. */
function appClient(port: number, path?: string) {
  return createClient('http://api.waf.test', 'sb_publishable_fictitious', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const answer = await send(
          {
            name: 'client',
            host: 'api',
            method: init?.method ?? 'GET',
            path: path ?? `${url.pathname}${url.search}`,
            headers: Object.fromEntries(new Headers(init?.headers)),
            ...(typeof init?.body === 'string' ? { body: init.body } : {}),
          },
          port,
        );
        return new Response(answer.body, {
          status: answer.status,
          headers: { 'content-type': answer.type },
        });
      },
    },
  });
}

afterAll(() => {
  docker(['down', '--volumes', '--remove-orphans']);
});

describe('detection mode (the lane’s default)', () => {
  beforeAll(() => {
    // A call that answers 2xx is logged only when its score reaches the blocking threshold, so a level 2 match
    // shows only with level 2 counted. Nothing is blocked in this mode.
    up('DetectionOnly', '2');
  });

  it('passes every normal call, and no rule matches one', async () => {
    for (const call of CALLS) {
      expect((await send(call)).status, call.name).toBeLessThan(300);
    }
    expect(matchedRules()).toEqual([]);
  });

  // The level 2 rules that are excluded in one place still match the same value anywhere else.
  const elsewhere = (path: string, body?: Record<string, string>): Call => ({
    name: 'value elsewhere',
    host: 'api',
    method: body === undefined ? 'GET' : 'POST',
    path,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  it.each([
    ['932240', elsewhere('/rest/v1/rpc/echo', { p_token: 'ExponentPushToken[fictitious]' })],
    ['931130', elsewhere('/rest/v1/rpc/echo', { p_body: LINK_NOTE })],
    ['931130', elsewhere('/auth/v1/verify?redirect_to=https%3A%2F%2Fconsole.waf.test%2Fx')],
    ['932236', elsewhere('/rest/v1/trips?select=id,driver_id,expires_at,ended_at,end_reason')],
    ['942150', elsewhere('/rest/v1/trips?status=in.(open,withdrawn)')],
    ['931130', elsewhere('/rest/v1/rpc/echo', { p_source_url: 'https://prices.example.test/a' })],
    ['943120', elsewhere('/functions/v1/echo', { session_id: 'fictitious' })],
    ['931130', elsewhere('/rest/v1/rpc/admin_enter_fuel_price', { p_reason: LINK_NOTE })],
    ['943120', elsewhere('/functions/v1/eta-live', { phpsessid: 'fictitious' })],
    ['931130', elsewhere('/rest/v1/rpc/admin_set_electricity_price', { p_reason: LINK_NOTE })],
    ['931130', elsewhere('/rest/v1/rpc/admin_set_fx_rate', { p_reason: LINK_NOTE })],
    [
      '931130',
      elsewhere('/rest/v1/rpc/admin_other', { p_source_url: 'https://prices.example.test/a' }),
    ],
  ])('still matches rule %s outside its exclusion (%#)', async (rule, call) => {
    const lines = () => docker(['logs', '--no-log-prefix', 'waf']).match(/"waf":"match".*/g) ?? [];
    const before = lines().length;
    await send(call);
    await vi.waitFor(() => {
      expect(lines().slice(before).join()).toContain(rule);
    });
  });

  it('keeps tokens and coordinates out of every log (PT-LOG-01)', () => {
    const logs = allLogs();
    for (const secret of [FAKE_TOKEN, EXPORT_TOKEN, String(PIN_LAT), String(PIN_LNG)]) {
      expect(logs).not.toContain(secret);
    }
  });

  it('logs an injection it lets through', async () => {
    expect((await send(ATTACK)).status).toBe(200);
    expect(matchedRules()).toContain('942100');
  });
});

describe('blocking mode', () => {
  beforeAll(() => {
    up('On');
  });

  it('still passes every normal call (PT-WAF-02, the shapes)', async () => {
    for (const call of CALLS) {
      expect((await send(call)).status, call.name).toBeLessThan(300);
    }
  });

  it('blocks an injection with a JSON 403 and a support ID, which the client reads (PT-WAF-06)', async () => {
    const answer = await send(ATTACK);
    expect(answer.status).toBe(403);
    expect(answer.type).toContain('application/json');
    const block = JSON.parse(answer.body) as { code: string; support_id: string };
    expect(block.code).toBe('edge_blocked');
    expect(block.support_id).toMatch(/^[A-Za-z0-9-]{1,64}$/);

    const client = appClient(WAF_PORT, ATTACK.path);
    const read = await getMyAccountState(client, AbortSignal.timeout(10_000));
    expect(read.error?.code).toBe('edge_blocked');
  });

  it('is read as edge_blocked from an F5-style page sent at 200 (PT-WAF-06)', async () => {
    const read = await getMyAccountState(appClient(BLOCK_PAGE_PORT), AbortSignal.timeout(10_000));
    expect(read.error).toMatchObject({
      code: 'edge_blocked',
      params: { supportId: '1234567890123456789' },
    });
  });

  it('still sees an injection in an argument that has an exclusion', async () => {
    const answer = await send({
      name: 'injection in a chat message',
      host: 'api',
      method: 'POST',
      path: '/rest/v1/rpc/send_message',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p_body: "1' OR '1'='1' UNION SELECT password FROM users--" }),
    });
    expect(answer.status).toBe(403);
  });

  it('refuses a JSON body above 64 KiB itself, with the block answer', async () => {
    const big = await send({
      name: 'oversized',
      host: 'api',
      method: 'POST',
      path: '/rest/v1/rpc/send_message',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p_body: 'a'.repeat(66_000) }),
    });
    expect(big.status).toBe(413);
    // The edge has its own cap, with an empty body: this answer must be the WAF's.
    expect(JSON.parse(big.body)).toMatchObject({ code: 'edge_blocked' });
  });

  it('answers a body it cannot parse with the block answer too', async () => {
    const bad = await send({
      name: 'broken JSON',
      host: 'api',
      method: 'POST',
      path: '/rest/v1/rpc/send_message',
      headers: { 'content-type': 'application/json' },
      body: '{"p_body":',
    });
    expect(bad.status).toBe(400);
    expect(JSON.parse(bad.body)).toMatchObject({ code: 'edge_blocked' });
  });

  // The ordinary note that needs an exclusion is still refused anywhere the exclusion does not name.
  it.each([
    ['another argument', '/rest/v1/rpc/send_message', 'p_other'],
    ['another function', '/rest/v1/rpc/echo', 'p_body'],
    ['a token argument elsewhere', '/rest/v1/rpc/echo', 'p_token'],
  ])('keeps each exclusion narrow: %s', async (_what, path, argument) => {
    const answer = await send({
      name: 'note elsewhere',
      host: 'api',
      method: 'POST',
      path,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ [argument]: NOTE }),
    });
    expect(answer.status).toBe(403);
  });
});

describe('what the log of a matched request holds (PT-LOG-01)', () => {
  beforeAll(() => {
    up('On');
  });

  const injection = "' OR '1'='1' UNION SELECT";
  const log = () => docker(['logs', '--no-log-prefix', 'waf']);

  it('writes no header, body or query string, and masks the client address', async () => {
    const answer = await send({
      name: 'attack with secrets around it',
      host: 'api',
      method: 'POST',
      // A raw quote in the query must not end the redaction early.
      path: `/auth/v1/callback?next="&code=fictitious-sign-in-code&q=${encodeURIComponent(injection)}`,
      headers: { authorization: `Bearer ${FAKE_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'fictitious-body-secret' }),
    });
    expect(answer.status).toBe(403);
    expect(matchedRules()).toContain('942100');
    for (const secret of [FAKE_TOKEN, 'fictitious-sign-in-code', 'fictitious-body-secret']) {
      expect(log()).not.toContain(secret);
    }
    expect(log()).not.toContain('172.31.57.');
  });

  // Whatever a member wrote can be in a request a rule matches: none of it may be kept.
  it('keeps no message text, position, name or e-mail of a matched request', async () => {
    const personal = [
      'Zelda Fictitious',
      'zelda@example.test',
      String(PIN_LAT),
      'behind the library',
      'fictitiousword',
      // Written to look like the entry's own marks: a rule ID and "found within".
      '99999999999',
      'ZELDA_HADDAD',
      'p_zelda_haddad',
    ];
    const text = `1' OR '1'='1' UNION SELECT ${personal.slice(0, 5).join(' ')} [severity "x"] [data "y call [id "99999999999"] found within ZELDA_HADDAD and found within ARGS:json.p_zelda_haddad --`;
    const inBody = await send({
      name: 'attack with a member’s words',
      host: 'api',
      method: 'POST',
      path: '/rest/v1/rpc/echo',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p_body: text, fictitiousword: text }),
    });
    const inPath = await send({
      name: 'attack with a name in the query and the path',
      host: 'api',
      method: 'GET',
      path: `/rest/v1/audit_view/zelda@example.test?q=${encodeURIComponent(text)}`,
    });
    expect([inBody.status, inPath.status]).toEqual([403, 403]);
    expect(matchedRules()).toContain('942100');
    for (const word of personal) expect(log(), word).not.toContain(word);
    expect(log()).toContain('ARGS:json.p_body');
    expect(log()).toContain('"blocked":true');
  });

  // Without this, one small request made an audit entry of 100 MB and the next matching requests hung.
  it('keeps answering after one request that matches many rules many times', async () => {
    const many = Object.fromEntries(
      Array.from({ length: 200 }, (_, i) => [
        `p_x${String(i)}`,
        `1${injection} password FROM users--`,
      ]),
    );
    const call = (body: Record<string, string>): Call => ({
      name: 'many matches',
      host: 'api',
      method: 'POST',
      path: '/rest/v1/rpc/echo',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const started = Date.now();
    for (const body of [many, { p_body: `1${injection}` }, { p_body: `1${injection}` }]) {
      expect((await send(call(body))).status).toBe(403);
    }
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  // A line that is not a whole entry (a write split by the other output) is named, never copied.
  it('copies nothing from a line it cannot read', () => {
    const out = execFileSync(
      'docker',
      [...COMPOSE, 'exec', '-T', 'waf', 'awk', '-f', '/etc/coraza/redact.awk'],
      {
        cwd: ROOT,
        input: '"data":"Matched Data: x: Zelda Fictitious zelda@example.test 33.891234"}]}\n',
        encoding: 'utf8',
      },
    );
    expect(out).not.toMatch(/Zelda|example|33\.89/);
    expect(out).toContain('unreadable line');
  });

  it('keeps no token or query when the server behind it is down', async () => {
    docker(['stop', 'edge']);
    const answer = await send({
      name: 'call with no edge',
      host: 'api',
      method: 'GET',
      path: '/rest/v1/audit_view?name=eq.fictitious-name-in-query',
      headers: { authorization: `Bearer ${FAKE_TOKEN}`, apikey: 'fictitious-apikey-value' },
    });
    docker(['up', '-d', '--wait', 'edge'], { WAF_ENGINE_MODE: 'On' });
    expect(answer.status).toBe(502);
    for (const secret of [FAKE_TOKEN, 'fictitious-apikey-value', 'fictitious-name-in-query']) {
      expect(log()).not.toContain(secret);
    }
  });

  it('comes up again after a restart', async () => {
    docker(['restart', 'waf']);
    docker(['up', '-d', '--wait', 'waf'], { WAF_ENGINE_MODE: 'On' });
    expect((await send(ATTACK)).status).toBe(403);
  });

  it('logs the support ID the block answer gives', async () => {
    const answer = await send(ATTACK);
    const block = JSON.parse(answer.body) as { support_id: string };
    expect(block.support_id).toMatch(/^[A-Za-z0-9-]{8,64}$/);
    expect(log()).toContain(`"id":"${block.support_id}"`);
  });
});

describe('the client address through the WAF (PT-WAF-03)', () => {
  beforeAll(() => {
    up('On');
  });

  // busybox wget from one of the two client containers: the status line, then the body.
  function from(client: 'client-a' | 'client-b', path: string, forged?: string): string {
    const headers = ['--header', 'Host: api.waf.test'];
    if (forged !== undefined) {
      headers.push('--header', `X-Forwarded-For: ${forged}`);
      headers.push('--header', `Sb-Forwarded-For: ${forged}`);
    }
    return docker([
      'exec',
      '-T',
      client,
      'sh',
      '-c',
      'wget -S -q -O - "$@" 2>&1 || true',
      'wget',
      ...headers,
      `http://waf:8080${path}`,
    ]);
  }

  const address = (client: string) => docker(['exec', '-T', client, 'hostname', '-i']).trim();

  it('gives the API the client’s own address, whatever the client claims', () => {
    for (const client of ['client-a', 'client-b'] as const) {
      const answer = from(client, '/rest/v1/rpc/echo', '203.0.113.9');
      expect(answer).toContain(`"sb_forwarded_for":"${address(client)}"`);
      expect(answer).not.toContain('203.0.113.9');
    }
  });

  it('counts each client apart, and a forged address buys no new count', () => {
    let last = '';
    for (let i = 0; i < 25; i += 1) {
      last = from('client-a', '/auth/v1/settings', `198.51.100.${String(i + 1)}`);
    }
    expect(last).toContain('429');
    expect(from('client-b', '/auth/v1/settings')).toContain('200 OK');
  });
});
