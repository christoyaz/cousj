// B13b, the push rail end to end on the local stack (BUILD-STEPS B13 Done-when (2) and (4); 03 §3.20; 01
// §10.1, §4 rows 16 and 18): private.emit writes the outbox row, its trigger wakes notify-dispatch through
// pg_net with the signed header, the function claims through PostgREST's svc schema and sends to the fake
// Expo Push server on this machine, then marks. The suite starts `supabase functions serve` itself with a
// test secret it generates (never printed, never stored outside this run), writes that secret and the
// functions' address into the Vault for the run, and removes both, its rows and the served runtime at the
// end. `functions serve` replaces the container of `supabase start`'s own edge runtime, so the suite stops
// that one and renames it aside first, and renames it back and starts it again at the end (B13b round 1):
// the stack keeps its functions, and the readiness probe's 403 can only come from the served runtime.
// Fictitious recipients (`.test` e-mail), fictitious tokens; no real push service is ever called.
// Needs `pnpm dev:up`.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { join as joinPath } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFakeExpoServer, type FakeVerdict, type PushMessage } from '@cousj/push';
import { DB_CONTAINER } from '../checks/lib/containers.ts';
import { repoRoot } from '../checks/lib/repo.ts';
import { serveFake, type Served } from './fake-expo-node.ts';

const API = process.env['SUPABASE_API_URL'] ?? 'http://127.0.0.1:54321';
const FUNCTIONS = `${API}/functions/v1`;
const EDGE_CONTAINER = 'supabase_edge_runtime_cousj';
/** Where the stack's own edge runtime waits while the suite serves the functions. */
const KEPT_CONTAINER = `${EDGE_CONTAINER}_b13b_kept`;
// pg_net in the database container reaches the functions through the stack's gateway, by its network alias
// (private.call_function's address check takes no underscore, so not the container's name).
const FUNCTIONS_FROM_DB = 'http://kong:8000/functions/v1';
const RUN = randomBytes(4).toString('hex');
const SECRET = randomBytes(32).toString('hex');
const ACCESS = `b13b-e2e-${randomBytes(8).toString('hex')}`;
const MAYA = randomUUID();
const RAMI = randomUUID();
const token = (name: string): string => `ExponentPushToken[b13b-${RUN}-${name}]`;

/** psql as the owner. The SQL goes through stdin and stderr is kept, so a failure never echoes a value. */
function psql(sql: string): string {
  try {
    return execFileSync(
      'docker',
      [
        'exec',
        '-i',
        DB_CONTAINER,
        'psql',
        '-U',
        'postgres',
        '-d',
        'postgres',
        '-qAt',
        '-v',
        'ON_ERROR_STOP=1',
      ],
      { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
    ).trim();
  } catch {
    throw new Error('psql failed (its output is withheld: it may hold the test secret)');
  }
}

const sign = (name: string): string => {
  const seconds = String(Math.floor(Date.now() / 1000));
  return `v1:${seconds}:${createHmac('sha256', SECRET).update(`${name}:${seconds}`).digest('hex')}`;
};
const wake = (name: string): Promise<Response> =>
  fetch(`${FUNCTIONS}/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-internal-auth': sign(name) },
    body: '{}',
  });
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean, what: string, ms = 60_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}

/** The outbox rows of this run, by status. */
function statuses(prefix: string): Record<string, number> {
  const out = psql(`select coalesce(json_object_agg(status, n), '{}') from (
    select status, count(*) as n from private.notification_outbox where dedupe_key like '${prefix}%'
    group by status) as s;`);
  return JSON.parse(out) as Record<string, number>;
}

let decide: (messages: readonly PushMessage[]) => FakeVerdict = () => ({ kind: 'ok' });
const fake = createFakeExpoServer({
  accessToken: ACCESS,
  deadTokens: [token('rami-old')],
  decide: (messages) => decide(messages),
});
let served: Served | undefined;
let serve: ChildProcess | undefined;
let vaultWritten = false;
/** Whether `supabase start`'s own edge runtime was running before the suite (round 1: it must be again after). */
let stackRuntime = false;
let keptAside = false;

/**
 * Resolves once the child has exited, or after `ms` (B13b round 2): on Linux the CLI's own SIGTERM clean-up
 * removes its container by name, so it must be over before the stack's runtime takes that name back.
 */
function exited(child: ChildProcess, ms: number): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/** Whether a container of exactly this name exists, running or not. */
function exists(name: string): boolean {
  return (
    execFileSync('docker', ['ps', '-aq', '--filter', `name=^/${name}$`], {
      encoding: 'utf8',
    }).trim() !== ''
  );
}

/** Whether a container of exactly this name is running. */
function running(name: string): boolean {
  return (
    execFileSync(
      'docker',
      ['ps', '-q', '--filter', `name=^/${name}$`, '--filter', 'status=running'],
      {
        encoding: 'utf8',
      },
    ).trim() !== ''
  );
}

const delivered = (id: string): number =>
  fake.deliveries.filter((delivery) => delivery.message.data['id'] === id).length;
const notificationIds = (prefix: string): string[] =>
  psql(
    `select notification_id from private.notification_outbox where dedupe_key like '${prefix}%' order by id;`,
  )
    .split('\n')
    .filter((line) => line !== '');

beforeAll(async () => {
  if (exists(KEPT_CONTAINER))
    throw new Error(
      `${KEPT_CONTAINER} is left from an earlier run: rename it back to ${EDGE_CONTAINER} and start it`,
    );
  stackRuntime = running(EDGE_CONTAINER);
  served = await serveFake(fake.handle, process.platform === 'linux' ? '0.0.0.0' : '127.0.0.1');
  const existing = psql(`select count(*) from vault.secrets
    where name in ('internal_functions_url', 'internal_functions_secret');`);
  if (existing !== '0')
    throw new Error(
      'the Vault already holds the internal function entries; refusing to replace them',
    );
  psql(`insert into auth.users (id, instance_id, aud, role, email) values
      ('${MAYA}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b13b-${RUN}-maya@cousj.test'),
      ('${RAMI}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b13b-${RUN}-rami@cousj.test');
    insert into public.profiles (id, first_name, last_name) values ('${MAYA}', 'Maya', 'Test'), ('${RAMI}', 'Rami', 'Test');
    insert into public.push_tokens (user_id, token, platform, app_version) values
      ('${MAYA}', '${token('maya')}', 'android', '1.0.0'),
      ('${RAMI}', '${token('rami-old')}', 'android', '1.0.0'),
      ('${RAMI}', '${token('rami-new')}', 'android', '1.0.0');`);
  vaultWritten = true;
  psql(`select vault.create_secret('${SECRET}', 'internal_functions_secret');
    select vault.create_secret('${FUNCTIONS_FROM_DB}', 'internal_functions_url');`);
  if (exists(EDGE_CONTAINER)) {
    execFileSync('docker', ['stop', EDGE_CONTAINER], { stdio: 'ignore' });
    execFileSync('docker', ['rename', EDGE_CONTAINER, KEPT_CONTAINER], { stdio: 'ignore' });
    keptAside = true;
  }
  serve = spawn(
    process.execPath,
    [joinPath(repoRoot, 'node_modules/supabase/dist/supabase.js'), 'functions', 'serve'],
    {
      cwd: repoRoot,
      stdio: 'ignore',
      env: {
        ...process.env,
        INTERNAL_FUNCTIONS_SECRET: SECRET,
        EXPO_PUSH_URL: `http://host.docker.internal:${String(served.port)}/--/api/v2`,
        EXPO_ACCESS_TOKEN: ACCESS,
      },
    },
  );
  const end = Date.now() + 120_000;
  for (;;) {
    const status = await fetch(`${FUNCTIONS}/notify-dispatch`, { method: 'POST', body: '{}' })
      .then((response) => response.status)
      .catch(() => 0);
    if (status === 403) break;
    if (Date.now() > end) throw new Error('supabase functions serve did not come up');
    await sleep(1000);
  }
}, 180_000);

afterAll(async () => {
  if (serve !== undefined) {
    serve.kill();
    await exited(serve, 20_000);
  }
  try {
    // The served runtime's container only: the stack's own waits under KEPT_CONTAINER.
    execFileSync('docker', ['rm', '-f', EDGE_CONTAINER], { stdio: 'ignore' });
  } catch {
    // already gone: the CLI removed its container on exit
  }
  if (keptAside) {
    execFileSync('docker', ['rename', KEPT_CONTAINER, EDGE_CONTAINER], { stdio: 'ignore' });
    if (stackRuntime) execFileSync('docker', ['start', EDGE_CONTAINER], { stdio: 'ignore' });
  }
  if (vaultWritten) {
    psql(`delete from vault.secrets where name in ('internal_functions_url', 'internal_functions_secret');
      delete from auth.users where id in ('${MAYA}', '${RAMI}');`);
  }
  await served?.close();
  if (stackRuntime && !running(EDGE_CONTAINER))
    throw new Error("the suite left the stack without supabase start's edge runtime");
}, 60_000);

describe('the svc schema through PostgREST (02 DM-4, 08 AZ-1)', () => {
  it('refuses the svc RPCs to a client key: only the server key has USAGE', async () => {
    const response = await fetch(`${API}/rest/v1/rpc/outbox_claim`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-profile': 'svc',
        apikey: publishable(),
      },
      body: JSON.stringify({ p_batch: 1 }),
    });
    expect(response.ok).toBe(false);
    expect([401, 403]).toContain(response.status);
  });
});

describe('notify-dispatch end to end against the fake Expo Push server (B13 Done-when (2))', () => {
  it('50 sends, each refused once (503, 429, 500 or an error ticket) and retried by parallel dispatchers, reach the device exactly once', async () => {
    const prefix = `b13b:${RUN}:dup:`;
    const seen = new Set<string>();
    const kinds = [503, 429, 500, 'tickets'] as const;
    let refusals = 0;
    let refusedRequests = 0;
    decide = (messages) => {
      const fresh = messages.flatMap((message, index) => {
        const id = message.data['id'] ?? '';
        return seen.has(id) ? [] : [{ id, index }];
      });
      if (fresh.length === 0) return { kind: 'ok' };
      for (const { id } of fresh) seen.add(id);
      refusals += fresh.length;
      const kind = kinds[refusedRequests++ % kinds.length] ?? 503;
      return kind === 'tickets'
        ? { kind, errors: new Map(fresh.map(({ index }) => [index, 'MessageRateExceeded'])) }
        : { kind: 'http', status: kind };
    };
    const before = fake.sendRequests();
    // Four events' transactions, so the first sends are four requests, one refused in each way.
    for (const [from, to] of [
      [1, 13],
      [14, 26],
      [27, 38],
      [39, 50],
    ]) {
      psql(`select private.emit('request.created', '${MAYA}', '{}'::jsonb, '${prefix}' || g)
        from generate_series(${String(from)}, ${String(to)}) as g;`);
      await until(
        () => (statuses(prefix)['failed'] ?? 0) === to,
        `rows ${String(from)} to ${String(to)} to fail once`,
      );
    }
    let wakes = 0;
    for (let round = 0; (statuses(prefix)['sent'] ?? 0) < 50; round += 1) {
      if (round > 30) throw new Error('the retries did not finish');
      // The back-off (2^attempts minutes) is passed by hand; six dispatchers are woken at once.
      psql(`update private.notification_outbox set next_attempt_at = now()
        where dedupe_key like '${prefix}%' and status = 'failed';`);
      const answers = await Promise.all(Array.from({ length: 6 }, () => wake('notify-dispatch')));
      wakes += answers.length;
      expect(answers.every((answer) => answer.status === 200)).toBe(true);
      await sleep(500);
    }
    const ids = notificationIds(prefix);
    const counts = ids.map(delivered);
    const attempts =
      psql(`select string_agg(distinct attempts::text, ',') from private.notification_outbox
      where dedupe_key like '${prefix}%';`);
    const duplicates = counts.reduce((sum, count) => sum + Math.max(0, count - 1), 0);
    console.log(
      `dup-run: rows=${String(ids.length)} refused_first=${String(refusals)} refused_requests=${String(refusedRequests)} send_requests=${String(fake.sendRequests() - before)} extra_wakes=${String(wakes)} delivered=${String(counts.reduce((a, b) => a + b, 0))} duplicates=${String(duplicates)} attempts=${attempts}`,
    );
    expect(ids).toHaveLength(50);
    expect(refusals).toBe(50);
    expect(counts.every((count) => count === 1)).toBe(true);
    expect(duplicates).toBe(0);
    expect(statuses(prefix)).toEqual({ sent: 50 });
    expect(attempts).toBe('2');
  }, 180_000);

  it('a response lost after Expo accepted is the one case that pushes twice (03 §3.20 step 5, at least once)', async () => {
    const prefix = `b13b:${RUN}:lost:`;
    const seen = new Set<string>();
    decide = (messages) => {
      const fresh = messages.some((message) => !seen.has(message.data['id'] ?? ''));
      for (const message of messages) seen.add(message.data['id'] ?? '');
      return fresh ? { kind: 'lost' } : { kind: 'ok' };
    };
    psql(`select private.emit('request.created', '${MAYA}', '{}'::jsonb, '${prefix}1');`);
    await until(() => (statuses(prefix)['failed'] ?? 0) === 1, 'the lost round');
    psql(
      `update private.notification_outbox set next_attempt_at = now() where dedupe_key like '${prefix}%';`,
    );
    await wake('notify-dispatch');
    await until(() => (statuses(prefix)['sent'] ?? 0) === 1, 'the retry');
    const [id] = notificationIds(prefix);
    console.log(`lost-run: rows=1 delivered=${String(delivered(id ?? ''))}`);
    expect(delivered(id ?? '')).toBe(2);
  }, 120_000);

  it('a DeviceNotRegistered ticket prunes the token at once; the other device gets the push', async () => {
    decide = () => ({ kind: 'ok' });
    const prefix = `b13b:${RUN}:dead:`;
    psql(`select private.emit('request.created', '${RAMI}', '{}'::jsonb, '${prefix}1');`);
    await until(() => (statuses(prefix)['sent'] ?? 0) === 1, 'the send');
    const [id] = notificationIds(prefix);
    expect(
      fake.deliveries.filter((d) => d.message.data['id'] === id).map((d) => d.message.to),
    ).toEqual([token('rami-new')]);
    // The function marks the row before it prunes, so `sent` can be read while the dead token is still there.
    const tokens = () =>
      psql(`select string_agg(token, ',') from public.push_tokens where user_id = '${RAMI}';`);
    await until(() => tokens() === token('rami-new'), 'the prune', 15_000);
    expect(tokens()).toBe(token('rami-new'));
  }, 60_000);
});

describe('push-receipts end to end (03 §3.20 step 5)', () => {
  it('a DeviceNotRegistered receipt, read 15 to 65 minutes after the send, prunes the token', async () => {
    const prefix = `b13b:${RUN}:dead:`;
    fake.deadTokens.add(token('rami-new'));
    psql(`update private.notification_outbox set sent_at = now() - interval '20 minutes'
      where dedupe_key like '${prefix}%';`);
    // Registered before that push was sent, as a token whose receipt counts is.
    psql(
      `update public.push_tokens set last_seen_at = now() - interval '1 day' where user_id = '${RAMI}';`,
    );
    const answer = await wake('push-receipts');
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ checked: 1, errors: 1, pruned: 1 });
    expect(psql(`select count(*) from public.push_tokens where user_id = '${RAMI}';`)).toBe('0');
  }, 60_000);
});

describe('latency, outbox row to the fake server (B13 Done-when (4), locally)', () => {
  it('p95 under 10 s over 20 sends', async () => {
    decide = () => ({ kind: 'ok' });
    const prefix = `b13b:${RUN}:p95:`;
    const latencies: number[] = [];
    for (let index = 1; index <= 20; index += 1) {
      const count = fake.deliveries.length;
      // From before the event's transaction starts (psql through docker exec included) to the delivery.
      const start = performance.now();
      psql(
        `select private.emit('request.created', '${MAYA}', '{}'::jsonb, '${prefix}${String(index)}');`,
      );
      await until(() => fake.deliveries.length > count, `send ${String(index)}`, 15_000);
      latencies.push((fake.deliveries[count]?.at ?? 0) - start);
    }
    const sorted = [...latencies].sort((a, b) => a - b);
    const p95 = sorted[Math.ceil(0.95 * sorted.length) - 1] ?? Infinity;
    console.log(
      `p95-run: n=20 p50=${(sorted[9] ?? 0).toFixed(0)}ms p95=${p95.toFixed(0)}ms max=${(sorted[19] ?? 0).toFixed(0)}ms all=${latencies.map((ms) => ms.toFixed(0)).join(',')}`,
    );
    expect(p95).toBeLessThan(10_000);
  }, 400_000);
});

/** The local stack's publishable key, from the CLI (a local default, never printed). */
function publishable(): string {
  const out = execFileSync(
    process.execPath,
    [joinPath(repoRoot, 'node_modules/supabase/dist/supabase.js'), 'status', '-o', 'json'],
    { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  return (JSON.parse(out) as { PUBLISHABLE_KEY?: string }).PUBLISHABLE_KEY ?? '';
}
