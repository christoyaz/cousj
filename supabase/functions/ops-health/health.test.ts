// ops-health (design 01 §14.4, §14.5; B16a part 4): the watchdog's view of the stack, behind the
// x-ops-token header. Status only: never a member's data, a token or an error text. Fictitious values only.
import assert from 'node:assert/strict';
import {
  assess,
  BACKUP_AGE_MAX_H,
  cronPeriodSeconds,
  DISK_USED_MAX_PCT,
  opsHealthHandler,
  OUTBOX_LAG_MAX_S,
  type HostReading,
  type Snapshot,
} from './health.ts';

const NOW = Date.parse('2026-12-15T18:00:00Z');
const TOKEN = 'ops-health-test-token-0123456789abcdef';
const iso = (secondsAgo: number): string => new Date(NOW - secondsAgo * 1000).toISOString();

const healthy = (): Snapshot => ({
  outbox_lag_s: 4,
  outbox_failed_24h: 0,
  jobs: [
    {
      job: 'outbox-sweep',
      schedule: '* * * * *',
      active: true,
      last_success_at: iso(30),
      failed_24h: 0,
    },
    {
      job: 'push-receipts',
      schedule: '11-59/15 * * * *',
      active: true,
      last_success_at: iso(600),
      failed_24h: 0,
    },
  ],
});

Deno.test('a cron schedule gives its period; an unknown shape counts as daily', () => {
  assert.equal(cronPeriodSeconds('* * * * *'), 60);
  assert.equal(cronPeriodSeconds('*/5 * * * *'), 300);
  assert.equal(cronPeriodSeconds('11-59/15 * * * *'), 900);
  assert.equal(cronPeriodSeconds('2-59/5 * * * *'), 5 * 60); // 57 -> 02 of the next hour is 5 min too
  assert.equal(cronPeriodSeconds('0-10/5 * * * *'), 50 * 60); // a range that stops short: 10 -> 00 is 50 min
  assert.equal(cronPeriodSeconds('7 * * * *'), 3600);
  assert.equal(cronPeriodSeconds('30 2 * * *'), 86_400);
  assert.equal(cronPeriodSeconds('0 3 * * 1'), 86_400 * 7);
  assert.equal(cronPeriodSeconds('30 seconds'), 86_400);
  assert.equal(cronPeriodSeconds('nonsense'), 86_400);
});

Deno.test('a healthy snapshot is ok, with the checks 01 §14.5 names', () => {
  const body = assess(healthy(), NOW, {
    env: 'staging',
    version: 'a'.repeat(40),
  });
  assert.equal(body.ok, true);
  assert.equal(body.env, 'staging');
  assert.equal(body.version, 'a'.repeat(40));
  assert.deepEqual(body.checks, {
    db: true,
    outbox_lag_s: 4,
    outbox_failed_24h: 0,
    cron_failed_24h: 0,
    cron_stale: [],
    // Not monitored (no status folder, no OSRM): null, never false.
    backup_age_h: null,
    backup_fresh: null,
    disk_used_pct: null,
    disk_ok: null,
    osrm: null,
  });
});

Deno.test('each threshold of 01 §14.5 turns ok false', () => {
  const lag = healthy();
  lag.outbox_lag_s = OUTBOX_LAG_MAX_S + 1;
  assert.equal(assess(lag, NOW, { env: 'staging', version: '' }).ok, false);

  const failed = healthy();
  failed.jobs[1] = { ...failed.jobs[1]!, failed_24h: 1 };
  const failedBody = assess(failed, NOW, { env: 'staging', version: '' });
  assert.equal(failedBody.ok, false);
  assert.equal(failedBody.checks.cron_failed_24h, 1);

  // Stale: no success for three of its periods (3 × 15 minutes for push-receipts).
  const stale = healthy();
  stale.jobs[1] = { ...stale.jobs[1]!, last_success_at: iso(3 * 900 + 1) };
  const staleBody = assess(stale, NOW, { env: 'staging', version: '' });
  assert.equal(staleBody.ok, false);
  assert.deepEqual(staleBody.checks.cron_stale, ['push-receipts']);

  const never = healthy();
  never.jobs[0] = { ...never.jobs[0]!, last_success_at: null };
  assert.deepEqual(assess(never, NOW, { env: 'staging', version: '' }).checks.cron_stale, [
    'outbox-sweep',
  ]);
});

Deno.test('lag at the limit, a paused job and dead push rows leave ok true', () => {
  const snapshot = healthy();
  snapshot.outbox_lag_s = OUTBOX_LAG_MAX_S;
  snapshot.outbox_failed_24h = 3; // reported, not a threshold (01 §14.5)
  snapshot.jobs.push({
    job: 'paused',
    schedule: '* * * * *',
    active: false,
    last_success_at: null,
    failed_24h: 0,
  });
  assert.equal(assess(snapshot, NOW, { env: 'staging', version: '' }).ok, true);
});

function handler(
  overrides: {
    token?: string | undefined;
    snapshot?: () => Promise<Snapshot>;
  } = {},
) {
  const logs: string[] = [];
  const serve = opsHealthHandler({
    config: {
      token: 'token' in overrides ? overrides.token : TOKEN,
      env: 'staging',
      version: 'b'.repeat(40),
    },
    snapshot: overrides.snapshot ?? (() => Promise.resolve(healthy())),
    now: () => NOW,
    log: (line) => logs.push(line),
  });
  return { serve, logs };
}

const get = (headers: Record<string, string> = { 'x-ops-token': TOKEN }, method = 'GET'): Request =>
  new Request('http://functions/ops-health', { method, headers });

Deno.test('the right token gets the status, never cached', async () => {
  const response = await handler().serve(get());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('content-type'), 'application/json');
  const body = (await response.json()) as { ok: boolean; version: string };
  assert.equal(body.ok, true);
  assert.equal(body.version, 'b'.repeat(40));
});

Deno.test('a missing or wrong token gets 401 and nothing else', async () => {
  const cases: Record<string, string>[] = [
    {},
    { 'x-ops-token': 'wrong' },
    { 'x-ops-token': `${TOKEN}x` },
  ];
  for (const headers of cases) {
    const response = await handler().serve(get(headers));
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'forbidden' });
  }
});

Deno.test('with no token configured, or a short one, nothing is answered', async () => {
  for (const token of [undefined, '', 'short-token']) {
    const response = await handler({ token }).serve(get({ 'x-ops-token': token ?? '' }));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'not_configured' });
  }
});

Deno.test('HEAD answers like GET; the header name is matched in any case', async () => {
  const head = await handler().serve(get({ 'X-OPS-TOKEN': TOKEN }, 'HEAD'));
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('cache-control'), 'no-store');
  await head.body?.cancel();
});

Deno.test('only GET and HEAD', async () => {
  const response = await handler().serve(get({ 'x-ops-token': TOKEN }, 'POST'));
  assert.equal(response.status, 405);
  await response.body?.cancel();
});

Deno.test(
  'a failing check answers 503 with ok false, so a status-only probe also sees it',
  async () => {
    const lagging = healthy();
    lagging.outbox_lag_s = OUTBOX_LAG_MAX_S + 60;
    const response = await handler({ snapshot: () => Promise.resolve(lagging) }).serve(get());
    assert.equal(response.status, 503);
    assert.equal(((await response.json()) as { ok: boolean }).ok, false);
  },
);

Deno.test('a database that does not answer is db false, with no error text', async () => {
  const { serve, logs } = handler({
    snapshot: () => Promise.reject(new Error('connection refused to postgres://secret@db')),
  });
  const response = await serve(get());
  assert.equal(response.status, 503);
  const text = await response.text();
  assert.equal((JSON.parse(text) as { checks: { db: boolean } }).checks.db, false);
  assert.doesNotMatch(text, /secret|refused|postgres/);
  assert.doesNotMatch(logs.join('\n'), /secret|postgres:/);
});

const ABOUT = { env: 'staging', version: '' };
const freshHost = (): HostReading => ({
  backup_at: iso(3 * 3600),
  disk_at: iso(2 * 3600),
  disk_used_pct: 55,
});

Deno.test('a monitored host with a fresh backup and room on the disk is ok', () => {
  const body = assess(healthy(), NOW, ABOUT, freshHost());
  assert.equal(body.ok, true);
  assert.equal(body.checks.backup_age_h, 3);
  assert.equal(body.checks.backup_fresh, true);
  assert.equal(body.checks.disk_used_pct, 55);
  assert.equal(body.checks.disk_ok, true);
});

Deno.test(
  'a backup a minute past 26 h reads 26.1, never the limit itself, and is not fresh',
  () => {
    const body = assess(healthy(), NOW, ABOUT, {
      ...freshHost(),
      backup_at: iso(BACKUP_AGE_MAX_H * 3600 + 60),
    });
    assert.equal(body.checks.backup_age_h, 26.1);
    assert.equal(body.checks.backup_fresh, false);
  },
);

Deno.test('backup age is reported in tenths of an hour and turns ok false past 26 h', () => {
  const limit = assess(healthy(), NOW, ABOUT, {
    ...freshHost(),
    backup_at: iso(BACKUP_AGE_MAX_H * 3600),
  });
  assert.equal(limit.ok, true);
  assert.equal(limit.checks.backup_age_h, BACKUP_AGE_MAX_H);
  const late = assess(healthy(), NOW, ABOUT, {
    ...freshHost(),
    backup_at: iso(BACKUP_AGE_MAX_H * 3600 + 360),
  });
  assert.equal(late.ok, false);
  assert.equal(late.checks.backup_age_h, 26.1);
  assert.equal(late.checks.backup_fresh, false);
  assert.equal(late.checks.disk_ok, true);
});

Deno.test('a monitored host with no readable backup time is not fresh, never a silent pass', () => {
  for (const backup_at of [null, 'garbage', iso(-3600)]) {
    const body = assess(healthy(), NOW, ABOUT, { ...freshHost(), backup_at });
    assert.equal(body.ok, false, String(backup_at));
    assert.equal(body.checks.backup_age_h, null);
    assert.equal(body.checks.backup_fresh, false);
  }
  // a few minutes ahead of this clock is skew, not the future
  const skew = assess(healthy(), NOW, ABOUT, { ...freshHost(), backup_at: iso(-120) });
  assert.equal(skew.ok, true);
  assert.equal(skew.checks.backup_age_h, 0);
});

Deno.test('disk use over 80 % turns ok false; 80 % itself does not', () => {
  const atLimit = assess(healthy(), NOW, ABOUT, {
    ...freshHost(),
    disk_used_pct: DISK_USED_MAX_PCT,
  });
  assert.equal(atLimit.ok, true);
  const over = assess(healthy(), NOW, ABOUT, {
    ...freshHost(),
    disk_used_pct: DISK_USED_MAX_PCT + 1,
  });
  assert.equal(over.ok, false);
  assert.equal(over.checks.disk_used_pct, 81);
  assert.equal(over.checks.disk_ok, false);
  assert.equal(over.checks.backup_fresh, true);
});

Deno.test(
  'a disk figure that is missing, unreadable or older than two days is unknown, so not ok',
  () => {
    const cases: Partial<HostReading>[] = [
      { disk_used_pct: null },
      { disk_at: null },
      { disk_at: iso(49 * 3600) },
      { disk_at: iso(-3600) },
      { disk_used_pct: 101 },
      { disk_used_pct: Number.NaN },
    ];
    for (const change of cases) {
      const body = assess(healthy(), NOW, ABOUT, { ...freshHost(), ...change });
      assert.equal(body.ok, false, JSON.stringify(change));
      assert.equal(body.checks.disk_used_pct, null);
      assert.equal(body.checks.disk_ok, false);
    }
    assert.equal(
      assess(healthy(), NOW, ABOUT, { ...freshHost(), disk_at: iso(47 * 3600) }).ok,
      true,
    );
  },
);

Deno.test('OSRM false turns ok false; true and null do not', () => {
  assert.equal(assess(healthy(), NOW, ABOUT, undefined, true).ok, true);
  assert.equal(assess(healthy(), NOW, ABOUT, undefined, null).ok, true);
  const down = assess(healthy(), NOW, ABOUT, undefined, false);
  assert.equal(down.ok, false);
  assert.equal(down.checks.osrm, false);
});

Deno.test('with the database down the host and OSRM answers are still reported', () => {
  const body = assess(undefined, NOW, ABOUT, freshHost(), true);
  assert.equal(body.ok, false);
  assert.equal(body.checks.db, false);
  assert.equal(body.checks.backup_age_h, 3);
  assert.equal(body.checks.osrm, true);
});

Deno.test(
  'the handler reads the host and OSRM, and a reader that fails does not leak its error',
  async () => {
    const logs: string[] = [];
    const serve = (
      host: () => Promise<HostReading | undefined>,
      osrm: () => Promise<boolean | null>,
    ) =>
      opsHealthHandler({
        config: { token: TOKEN, env: 'staging', version: '' },
        snapshot: () => Promise.resolve(healthy()),
        host,
        osrm,
        now: () => NOW,
        log: (line) => logs.push(line),
      });
    const good = await serve(
      () => Promise.resolve(freshHost()),
      () => Promise.resolve(true),
    )(get());
    assert.equal(good.status, 200);
    assert.equal(((await good.json()) as { checks: { osrm: boolean } }).checks.osrm, true);

    const broken = await serve(
      () => Promise.reject(new Error('EACCES /status/secret-path')),
      () => Promise.reject(new Error('http://osrm:5000/route/33.9,35.6')),
    )(get());
    assert.equal(broken.status, 503);
    const text = await broken.text();
    const body = JSON.parse(text) as { checks: Record<string, unknown> };
    assert.equal(body.checks['backup_fresh'], false);
    assert.equal(body.checks['osrm'], false);
    assert.doesNotMatch(text + logs.join('\n'), /EACCES|secret-path|osrm:5000|33\.9/);
  },
);

// Issue 1353: the self-hosted runtime gives a function no mounted file, so the backup job also writes the two facts
// to the database and the snapshot carries them.
const UNREADABLE: HostReading = { backup_at: null, disk_at: null, disk_used_pct: null };

Deno.test('the database answers for a status folder the function cannot read', () => {
  const snapshot = {
    ...healthy(),
    host: { backup_at: iso(3600), disk_at: iso(3600), disk_used_pct: 49 },
  };
  const health = assess(snapshot, NOW, { env: 'staging', version: '' }, UNREADABLE);
  assert.equal(health.checks.backup_fresh, true);
  assert.equal(health.checks.disk_ok, true);
  assert.equal(health.checks.disk_used_pct, 49);
  assert.equal(health.checks.host_status, undefined);
  assert.equal(health.ok, true);
});

Deno.test('no report from the files or the database is told apart from an old backup', () => {
  const empty = { ...healthy(), host: { backup_at: null, disk_at: null, disk_used_pct: null } };
  const none = assess(empty, NOW, { env: 'staging', version: '' }, UNREADABLE);
  assert.equal(none.checks.host_status, false);
  assert.equal(none.checks.backup_fresh, false);
  assert.equal(none.ok, false);

  const old = {
    ...healthy(),
    host: { backup_at: iso(100 * 3600), disk_at: null, disk_used_pct: null },
  };
  const stale = assess(old, NOW, { env: 'staging', version: '' }, UNREADABLE);
  assert.equal(stale.checks.host_status, undefined);
  assert.equal(stale.checks.backup_fresh, false);
});

Deno.test('a host that is not monitored stays null, whatever the database holds', () => {
  const snapshot = {
    ...healthy(),
    host: { backup_at: iso(3600), disk_at: iso(3600), disk_used_pct: 49 },
  };
  const health = assess(snapshot, NOW, { env: 'local', version: '' });
  assert.equal(health.checks.backup_fresh, null);
  assert.equal(health.checks.disk_ok, null);
  assert.equal(health.checks.host_status, undefined);
});

Deno.test('a disk report from the database that the last backup did not renew is unknown', () => {
  const at = (age: number) => ({
    ...healthy(),
    host: { backup_at: iso(3600), disk_at: iso(age), disk_used_pct: 49 },
  });
  const renewed = assess(at(BACKUP_AGE_MAX_H * 3600), NOW, ABOUT, UNREADABLE);
  assert.equal(renewed.checks.disk_ok, true);
  const missed = assess(at(BACKUP_AGE_MAX_H * 3600 + 60), NOW, ABOUT, UNREADABLE);
  assert.equal(missed.checks.disk_used_pct, null);
  assert.equal(missed.checks.disk_ok, false);
  assert.equal(missed.ok, false);
});
