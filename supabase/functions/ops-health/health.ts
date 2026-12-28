// ops-health's work (design 01 §14.4, §14.5; B16a part 4): the watchdog probe's view of the stack. It asks
// svc.ops_health for counts and times (no member data), decides what is stale here, and answers
// {ok, env, version, checks}: 200 when every check holds, 503 when one does not, so a probe that reads only
// the status also sees it. The caller sends x-ops-token, compared in constant time; with no token set, or
// one under 32 characters, nothing is answered. No answer or log line holds a token or an error text.
//
// The host's two facts come from the backup job's status files (./host.ts): backup_age_h turns ok false past
// 26 h, disk_used_pct past 80 %; each has a boolean next to it (backup_fresh, disk_ok) so the watchdog's alert
// can name the check. With no status folder (local, CI) both are null, never false; so is osrm when OSRM_URL
// is unset. 01 §14.5's idle_margin is Oracle-only and the staging host is not on Oracle (ADR 0017).

/** 01 §14.5: an outbox row due longer than this turns ok false. */
export const OUTBOX_LAG_MAX_S = 300;
/** 01 §14.5 cron_stale: a job with no success for three of its periods. */
export const STALE_PERIODS = 3;
export const MIN_TOKEN_LENGTH = 32;
/** 01 §14.5: a backup older than this turns ok false. */
export const BACKUP_AGE_MAX_H = 26;
/** 01 §14.5: a data disk fuller than this turns ok false. */
export const DISK_USED_MAX_PCT = 80;
/** The backup job measures the disk each night; a figure older than this is unknown, not current. */
export const DISK_READING_MAX_H = 48;
/** A stamp this far ahead of this clock is skew; further ahead is not a time we can trust. */
const SKEW_S = 300;

const DAY_S = 86_400;

export interface JobSnapshot {
  job: string;
  schedule: string;
  active: boolean;
  last_success_at: string | null;
  failed_24h: number;
}

/** What svc.ops_health returns. */
export interface Snapshot {
  outbox_lag_s: number;
  outbox_failed_24h: number;
  jobs: JobSnapshot[];
  /** What the backup job reported to the database (private.host_status). */
  host?: HostReading;
}

/** What the backup job left in the status folder, parsed (./host.ts); null is a file missing or malformed. */
export interface HostReading {
  backup_at: string | null;
  disk_at: string | null;
  disk_used_pct: number | null;
}

export interface Checks {
  db: boolean;
  outbox_lag_s: number | null;
  outbox_failed_24h: number | null;
  cron_failed_24h: number | null;
  cron_stale: string[];
  backup_age_h: number | null;
  backup_fresh: boolean | null;
  disk_used_pct: number | null;
  disk_ok: boolean | null;
  osrm: boolean | null;
  /** Only when a monitored host has reported nothing. */
  host_status?: boolean;
}

export interface Health {
  ok: boolean;
  env: string;
  version: string;
  checks: Checks;
}

/**
 * The period of a five-field cron schedule, for the shapes our jobs use: every n minutes (`*`, `*\/n`,
 * `a-b/n`), hourly (`m *`), daily (`m h *`), weekly (`m h * * d`). Anything else counts as daily, so an
 * unusual schedule can only be called stale later, never sooner.
 */
export function cronPeriodSeconds(schedule: string): number {
  const fields = schedule.trim().split(/\s+/);
  if (fields.length !== 5) return DAY_S;
  const [minute, hour, dom, month, dow] = fields as [string, string, string, string, string];
  if (dom !== '*' || month !== '*') return DAY_S;
  const numeric = (field: string): boolean => /^\d{1,2}$/.test(field);
  if (hour === '*' && dow === '*') {
    if (minute === '*') return 60;
    const every = /^\*\/(\d{1,2})$/.exec(minute);
    if (every) return Number(every[1]) * 60;
    // a-b/n: the longest gap is n, or the wrap from the last run of one hour to the first of the next
    const range = /^(\d{1,2})-(\d{1,2})\/(\d{1,2})$/.exec(minute);
    if (range) {
      const [from, to, n] = [Number(range[1]), Number(range[2]), Number(range[3])];
      if (n < 1 || to < from) return DAY_S;
      const last = from + Math.floor((to - from) / n) * n;
      return Math.max(n, 60 - (last - from)) * 60;
    }
    if (numeric(minute)) return 3600;
    return DAY_S;
  }
  if (numeric(minute) && numeric(hour)) {
    return dow === '*' ? DAY_S : numeric(dow) ? 7 * DAY_S : DAY_S;
  }
  return DAY_S;
}

/** Hours in tenths, rounded up, so a figure at or under the limit is also fresh by the raw seconds. */
const hours = (seconds: number): number => Math.ceil(seconds / 360) / 10;

/** The host's checks. undefined: not monitored, so nothing is false. */
function hostChecks(
  host: HostReading | undefined,
  now: number,
): Pick<Checks, 'backup_age_h' | 'backup_fresh' | 'disk_used_pct' | 'disk_ok'> {
  if (host === undefined) {
    return { backup_age_h: null, backup_fresh: null, disk_used_pct: null, disk_ok: null };
  }
  const since = (stamp: string | null): number | null => {
    const seconds = stamp === null ? Number.NaN : (now - Date.parse(stamp)) / 1000;
    return Number.isFinite(seconds) && seconds >= -SKEW_S ? Math.max(0, seconds) : null;
  };
  const backup = since(host.backup_at);
  const diskAge = since(host.disk_at);
  const pct = host.disk_used_pct;
  const diskKnown =
    diskAge !== null &&
    diskAge <= DISK_READING_MAX_H * 3600 &&
    pct !== null &&
    Number.isInteger(pct) &&
    pct >= 0 &&
    pct <= 100;
  return {
    backup_age_h: backup === null ? null : hours(backup),
    backup_fresh: backup !== null && backup <= BACKUP_AGE_MAX_H * 3600,
    disk_used_pct: diskKnown ? pct : null,
    disk_ok: diskKnown && pct <= DISK_USED_MAX_PCT,
  };
}

/**
 * A monitored host's facts: what the database holds, else what the files say. The self-hosted runtime gives a
 * function no mounted file (issue 1353), so there the database is the source. The disk's time and share stay together.
 * The job reports the disk on every run, so a report older than a backup may be means the last one failed: unknown.
 */
function reported(files: HostReading, database: HostReading | undefined, now: number): HostReading {
  let disk = files;
  if (database?.disk_at) {
    const missed = !((now - Date.parse(database.disk_at)) / 1000 <= BACKUP_AGE_MAX_H * 3600);
    disk = missed ? { ...database, disk_used_pct: null } : database;
  }
  return {
    backup_at: database?.backup_at ?? files.backup_at,
    disk_at: disk.disk_at,
    disk_used_pct: disk.disk_used_pct,
  };
}

export function assess(
  snapshot: Snapshot | undefined,
  now: number,
  about: { env: string; version: string },
  host?: HostReading,
  osrm: boolean | null = null,
): Health {
  const reading = host === undefined ? undefined : reported(host, snapshot?.host, now);
  const onHost = {
    ...hostChecks(reading, now),
    // Named apart from an old backup: nothing was reported at all, by the files or the database.
    ...(reading !== undefined && reading.backup_at === null && reading.disk_at === null
      ? { host_status: false }
      : {}),
  };
  const outside = onHost.backup_fresh !== false && onHost.disk_ok !== false && osrm !== false;
  if (snapshot === undefined) {
    return {
      ok: false,
      ...about,
      checks: {
        db: false,
        outbox_lag_s: null,
        outbox_failed_24h: null,
        cron_failed_24h: null,
        cron_stale: [],
        ...onHost,
        osrm,
      },
    };
  }
  const active = snapshot.jobs.filter((job) => job.active);
  const stale = active
    .filter((job) => {
      if (job.last_success_at === null) return true;
      const age = (now - Date.parse(job.last_success_at)) / 1000;
      return !(age <= STALE_PERIODS * cronPeriodSeconds(job.schedule));
    })
    .map((job) => job.job)
    .sort();
  const cronFailed = active.reduce((sum, job) => sum + job.failed_24h, 0);
  const checks: Checks = {
    db: true,
    outbox_lag_s: snapshot.outbox_lag_s,
    outbox_failed_24h: snapshot.outbox_failed_24h,
    cron_failed_24h: cronFailed,
    cron_stale: stale,
    ...onHost,
    osrm,
  };
  const ok =
    snapshot.outbox_lag_s <= OUTBOX_LAG_MAX_S && cronFailed === 0 && stale.length === 0 && outside;
  return { ok, ...about, checks };
}

export interface OpsConfig {
  token: string | undefined;
  env: string;
  version: string;
}

export interface OpsOptions {
  config: OpsConfig;
  snapshot: (now: number) => Promise<Snapshot>;
  /** The backup job's status files; undefined when no folder is configured. A failure counts as no files. */
  host?: () => Promise<HostReading | undefined>;
  /** The OSRM liveness probe: null when OSRM is not deployed. A failure counts as false. */
  osrm?: () => Promise<boolean | null>;
  now?: () => number;
  log?: (line: string) => void;
}

const encoder = new TextEncoder();

/** Constant-time: both sides are hashed first, so neither the length nor a prefix shows in the timing. */
async function sameToken(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(given)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left[index]! ^ right[index]!;
  }
  return diff === 0;
}

const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    },
  });

export function opsHealthHandler(options: OpsOptions): (request: Request) => Promise<Response> {
  const now = options.now ?? Date.now;
  const log = options.log ?? ((line: string) => console.log(line));
  return async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      await request.body?.cancel();
      return new Response(null, {
        status: 405,
        headers: { allow: 'GET, HEAD' },
      });
    }
    const expected = options.config.token;
    if (expected === undefined || expected.length < MIN_TOKEN_LENGTH) {
      return reply(503, { error: 'not_configured' });
    }
    if (!(await sameToken(request.headers.get('x-ops-token') ?? '', expected))) {
      return reply(401, { error: 'forbidden' });
    }
    const at = now();
    const [snapshot, host, osrm] = await Promise.all([
      options.snapshot(at).catch(() => {
        log('ops-health: the database did not answer');
        return undefined;
      }),
      (options.host ? options.host() : Promise.resolve(undefined)).catch((): HostReading => ({
        backup_at: null,
        disk_at: null,
        disk_used_pct: null,
      })),
      (options.osrm ? options.osrm() : Promise.resolve(null)).catch(() => false),
    ]);
    const health = assess(
      snapshot,
      at,
      { env: options.config.env, version: options.config.version },
      host,
      osrm,
    );
    return reply(health.ok ? 200 : 503, health);
  };
}
