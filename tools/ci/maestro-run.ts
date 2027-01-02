// The Android lane's flow runner (design 09 §4.11, §5.6; B21). It runs the flows of e2e/maestro tagged with a suite,
// one `maestro test` each, on the running emulator: a failed flow is run once more when --retry 1 (a pass then is
// flaky), --record films every attempt with adb (in three-minute parts, up to twelve minutes), --reset reloads the
// local demo data before every attempt (a flow that wrote cannot run twice on the same data), --minutes stops starting
// flows after that long, a flow under which the app crashes is stopped at once, fails with the crash text and is not
// run again (maestro-crash.ts), and a flow listed in e2e/maestro/quarantine.yaml is run and
// reported but never fails the run. It writes <out>/junit/, <out>/debug/, <out>/video/ and <out>/flaky.json.
// Before each attempt it puts back any `adb reverse` forward the run started with (device-link.ts) and closes the
// emulator's own "System UI isn't responding" dialog (system-dialog.ts). An app that stops responding fails its flow,
// with no second run.
// Maestro is MAESTRO_BIN, else the pinned 2.11.0 downloaded once and checked (ADR 0007). Linux.
// --suite sweep is the campus sweep (campus-sweep.ts): find-01 once per active campus of the seeded database (with
// --reset: the step that keeps every campus findable at any hour runs after it).
// --suite <tag>+<name>[+<name>] runs the suite with features.<name> switched on before each flow (a gate's run with
// its extra on, such as core+urgence); with --reset only, and an unknown name fails every flow.
// Usage: node tools/ci/maestro-run.ts --suite <tag>[+<name>] [--retry 0|1] [--record] [--reset] [--minutes <n>] [--part <i>/<n>] [--map test] [--font-scale <x.y>] [--out <folder>]
import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parse, parseAllDocuments } from 'yaml';
import { DB_CONTAINER } from '../checks/lib/containers.ts';
import { repoRoot } from '../checks/lib/repo.ts';
import { psql } from '../security/db.ts';
import {
  parseSweepRows,
  splitSweepFile,
  SWEEP_PREPARE_SQL,
  SWEEP_SQL,
  sweepEnv,
  sweepFlows,
} from './campus-sweep.ts';
import { installMaestro, MAESTRO, maestroEnv } from './ios-sim-run.ts';
import { baseline, forwardsOf, healDevice, type DeviceLink } from './device-link.ts';
import { CRASHED } from './maestro-crash.ts';
import { anrLogged, appHangs, closeSystemUiDialog, type Screen } from './system-dialog.ts';
import { TEST_MAP_URL } from './test-map.ts';
import { API_CONTAINER, LINK_FLOWS, LINK_URL } from './link-cut.ts';

const MAX_QUARANTINED = 2;
/** The flows the run of 24 Dec never reached: each part starts with one of them. */
const FIRST = ['trips/edit-notifies-free-cancel.yaml', 'trips/late-passenger-cancel.yaml'];
/** Chrome keeps Keycloak's session, and Keycloak refuses a second persona in the same browser. */
export const CLEAR_BROWSER = ['shell', 'pm', 'clear', 'com.android.chrome'];

/** The seeded holidays, from the migration that seeds them (every date written in it). */
function holidays(): Set<string> {
  const sql = readFileSync(
    join(repoRoot, 'supabase/migrations/20261222160000_b23_reference_rows.sql'),
    'utf8',
  );
  return new Set(sql.match(/(?<=')20\d\d-\d\d-\d\d(?=')/g) ?? []);
}

/** The flows that need another persona than the driver, or a value only the run knows (their headers). */
export function flowEnv(file: string, now: Date): Record<string, string> {
  if (file === 'chat/quick-reply.yaml') return { PERSONA_USERNAME: 'maya.khoury' };
  // Its second persona signs in on the same browser (its header).
  if (
    [
      'arrival/contest-no-show.yaml',
      'e4/double-blind.yaml',
      'find/post-pin-invited.yaml',
      'tripday/absent.yaml',
    ].includes(file)
  )
    return { CLEAR_CHROME: 'yes' };
  if (
    [
      'requests/declined.yaml',
      'requests/withdrawn.yaml',
      'requests/expired.yaml',
      'requests/auto-withdraw.yaml',
    ].includes(file)
  )
    return { CLEAR_CHROME: 'yes' };
  if (file === 'demo/core-scenes.yaml') return demoChainEnv(now);
  const campuses = file === 'find/campus-separation.yaml';
  const weekly = file === 'find/weekly-request.yaml';
  // map-01 part 2 and priv-01 need the same passenger and day as the search.
  const searches = [
    'find/search-request.yaml',
    'map/sheet-heights-results.yaml',
    'privacy/location-denied-works.yaml',
    'find/saved-search-alert.yaml',
  ];
  if (!searches.includes(file) && !campuses && !weekly) return {};
  // The search looks for the seed's T1 (Karim to CST), the one trip of his there on every run: the first day after
  // today in Beirut that is not a Monday (02 §14.2). Maya holds a seat on it, so Rana searches: no seat, and a recent
  // pin on Karim's way, which is where the pin picker opens. The campus flow also searches the day of his T2 (to
  // CSM), the next such day. The weekly flow takes a day of his seeded weekly trip (Tuesday to Friday,
  // demo-series.json S1) after T2's: on T1 and T2 the one-off trips leave the series no trip, and on a seeded holiday
  // it makes none.
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Beirut' });
  const first = notMondayAfter(new Date(`${today}T12:00:00Z`));
  const env = {
    PERSONA_USERNAME: 'rana.nassar',
    SEARCH_DAY: first.tomorrow ? 'Tomorrow' : dayChip(first.date),
  };
  if (weekly) {
    const day = weeklyDay(notMondayAfter(first.date).date);
    return { ...env, SEARCH_DAY: dayChip(day) };
  }
  // It signs in once for each search, on the same browser.
  return campuses
    ? { ...env, SECOND_DAY: dayChip(notMondayAfter(first.date).date), CLEAR_CHROME: 'yes' }
    : env;
}

/**
 * The chained demo run: DS-02 and DS-03 are on the next Monday, DS-06 on the next Wednesday, as the demo seed places
 * its trips. A weekly trip skips a seeded holiday, so on such a Monday the run publishes that one day only.
 */
function demoChainEnv(now: Date): Record<string, string> {
  const today = new Date(
    `${now.toLocaleDateString('en-CA', { timeZone: 'Asia/Beirut' })}T12:00:00Z`,
  );
  const next = (weekday: number): { date: Date; chip: string } => {
    const ahead = (weekday - today.getUTCDay() + 7) % 7 || 7;
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() + ahead);
    return { date, chip: ahead === 1 ? 'Tomorrow' : dayChip(date) };
  };
  const monday = next(1);
  // The seed keeps today's Monday or Wednesday while its trip is still ahead, and "Tomorrow" goes stale at midnight:
  // then no day is given and the flow refuses to start (its first step says why).
  const [hour, minute] = now
    .toLocaleTimeString('en-GB', { timeZone: 'Asia/Beirut', hour12: false })
    .split(':')
    .map(Number) as [number, number];
  const seedDay = [1, 3].includes(today.getUTCDay()) && hour * 60 + minute < 8 * 60 + 5;
  return {
    CLEAR_CHROME: 'yes',
    DEMO_DAY: seedDay || hour >= 23 ? '' : monday.chip,
    DEMO_WEEKLY: holidays().has(monday.date.toISOString().slice(0, 10)) ? 'no' : 'yes',
    DEMO_WED: next(3).chip,
  };
}

/** The first Tuesday to Friday after `day` that is no seeded holiday. */
function weeklyDay(day: Date): Date {
  const date = new Date(day);
  const closed = holidays();
  do date.setUTCDate(date.getUTCDate() + 1);
  while (
    date.getUTCDay() < 2 ||
    date.getUTCDay() > 5 ||
    closed.has(date.toISOString().slice(0, 10))
  );
  return date;
}

/** The next day that is not a Monday, and whether it is the very next one. */
function notMondayAfter(day: Date): { date: Date; tomorrow: boolean } {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + 1);
  const skipped = date.getUTCDay() === 1;
  if (skipped) date.setUTCDate(date.getUTCDate() + 1);
  return { date, tomorrow: !skipped };
}

/**
 * A later day's chip, as lib/time's formatDate writes it, with the device's own punctuation, so the comma is optional
 * (Maestro reads a regex). The app names the first day after today "Tomorrow" instead.
 */
function dayChip(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(date)
    .replace(/^(\w+),? /, '$1,? ');
}

/**
 * notif-01 opens a trip-change notice, and no earlier flow can leave one (each attempt starts from a reset): Karim
 * edits the note of his next trip that Maya rides, through update_trip as himself. Today's trip, which leaves within
 * minutes, is skipped. It fails in words when the seed holds no such trip.
 */
const TRIP_CHANGE_SQL = `do $$
declare
  v_driver uuid := (select id from auth.users where email = 'karim.haddad@net.demo.usj.test');
  v_passenger uuid := (select id from auth.users where email = 'maya.khoury@net.demo.usj.test');
  v_trip uuid;
  v_seq integer;
begin
  select t.id, t.edit_seq into v_trip, v_seq
  from public.trips as t
  join public.bookings as b on b.trip_id = t.id
  where t.driver_id = v_driver and b.passenger_id = v_passenger and b.status = 'confirmed'
    and t.departure_at > now() + interval '1 hour'
  order by t.departure_at
  limit 1;
  if not found then
    raise exception 'no trip of Karim with Maya an hour or more away';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_driver, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.update_trip(v_trip, v_seq, '{"notes": "Meet at the Kaslik exit sign"}'::jsonb);
  reset role;
end
$$;
`;

// e3-01: both price switches on, "Your impact" too, and a car for Karim. A block, so a seed with no such driver or model fails the step
// instead of running the flow with no car.
const PRICE_SQL = `update public.app_settings set value = 'true' where key in ('features.vehicles', 'features.pricing', 'features.impact');
do $$
begin
  insert into public.vehicles (owner_id, vehicle_model_id, model_year, colour, plate, is_default)
  select u.id, m.id, 2026, 'grey', 'X123', true
  from auth.users as u, public.vehicle_models as m
  where u.email = 'karim.haddad@net.demo.usj.test' and m.slug = 'ademe-kia-picanto-ice-1.2-at-2026';
  if not found then
    raise exception 'the seed has no driver or model for the price flow';
  end if;
end
$$;
`;

/**
 * find-02 and find-03 need a request pin that no seed holds: Rana posts one, through create_passenger_request as
 * herself, for the CST and at the arrival day and time of the given trip of Karim. For find-02 that trip is T1 (to
 * CST), so his sheet offers her. For find-03 it is T2 (to CSM): only the campus differs, so his sheet must not.
 */
function cstPinSql(tripId: string): string {
  return `do $$
declare
  v_passenger uuid := (select id from auth.users where email = 'rana.nassar@net.demo.usj.test');
  v_campus uuid := (select id from public.campuses where code = 'CST');
  v_arrival timestamp;
begin
  select coalesce(t.latest_arrival_at, t.planned_arrival_at) at time zone 'Asia/Beirut' into v_arrival
  from public.trips as t where t.id = '${tripId}';
  if not found then
    raise exception 'the seed has no trip ${tripId}';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_passenger, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.create_passenger_request('to_campus', v_campus, 33.908, 35.58, 'Jal el Dib',
    v_arrival::date, v_arrival::time);
  reset role;
end
$$;
`;
}

/**
 * "Next week's booking appears" (BUILD-STEPS B37): no flow can wait a week, so Rana gets a standing seat on Karim's
 * weekly trip to CST and the materialiser runs with a clock a week ahead, as the pgTAP tests do. The seat is inserted
 * as a row: asking for it in the app and accepting it is find/weekly-request.yaml.
 */
const NEXT_WEEK_SQL = `do $$
declare
  v_driver uuid := (select id from auth.users where email = 'karim.haddad@net.demo.usj.test');
  v_passenger uuid := (select id from auth.users where email = 'rana.nassar@net.demo.usj.test');
begin
  insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_point, pickup_label,
    pickup_offset_s)
  select s.id, v_passenger, v_driver, d.weekday,
    extensions.st_setsrid(extensions.st_makepoint(35.58, 33.908), 4326)::extensions.geography, 'Jal el Dib', 600
  from public.trip_series as s cross join lateral unnest(s.weekdays) as d(weekday)
  where s.driver_id = v_driver and s.direction = 'to_campus';
  perform private.job_materialise_series(now() + interval '7 days');
  if not exists (select from public.bookings where passenger_id = v_passenger and status = 'confirmed'
    and series_booking_id is not null and window_start_at > now() + interval '7 days') then
    raise exception 'the weekly seat made no booking a week ahead';
  end if;
end
$$;
`;

/**
 * SQL run on the local database after the reset and before the flow (its header says why); only with --reset.
 * No flow can wait out a request's life (03 RQ-5), so the trip tick's expiry job runs with a later p_now. An extra
 * ships switched off, so its flow turns its flag on; the next flow's reset turns it off again.
 */
export function flowSql(file: string): string | undefined {
  if (file === 'e3/price-lower-free.yaml') return PRICE_SQL;
  if (file === 'notifications/inbox-routes.yaml') return TRIP_CHANGE_SQL;
  // Dated back (resetArgs), the trip is already due to be closed by the job, which would leave no late mark.
  if (file === 'tripday/late-arrival.yaml') return "select cron.unschedule('auto-close');\n";
  if (file === 'find/weekly-next-week.yaml') return NEXT_WEEK_SQL;
  if (file === 'find/post-pin-invited.yaml')
    return cstPinSql('a2800000-0000-4000-8000-000000000001');
  if (file === 'find/two-campuses.yaml') return cstPinSql('a2800000-0000-4000-8000-000000000002');
  if (file === 'find/saved-search-alert.yaml') return SAVED_RIDE_DRIVER_SQL;
  if (file === 'requests/expired.yaml')
    return "select private.job_expire_requests(now() + interval '3 days');\n";
  const flag = FLOW_FLAGS[file];
  return flag === undefined
    ? undefined
    : `update public.app_settings set value = 'true' where key = '${flag}';\n`;
}

/**
 * e7-02's scripted driver (05 §19.2 "save; scripted driver publishes"), on the LOCAL database only: no flow can
 * publish as another member part way through, so a trigger does it as the ride is saved. The seeded scheduled trips
 * of that campus and direction become newly published, which is what the matching job looks for. The next reset
 * drops the trigger with everything else.
 */
const SAVED_RIDE_DRIVER_SQL = `update public.app_settings set value = 'true' where key = 'features.saved_searches';
create function public.e2e_publish_after_save() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.trips set created_at = now()
  where status = 'scheduled' and campus_id = new.campus_id and direction = new.direction and driver_id <> new.member_id;
  return new;
end
$$;
create trigger e2e_publish_after_save after insert on public.saved_searches
  for each row execute function public.e2e_publish_after_save();
`;

const FLOW_FLAGS: Record<string, string> = {
  'e1/photo-and-car.yaml': 'features.vehicles',
  'e4/double-blind.yaml': 'features.ratings',
  'e5/emergency.yaml': 'features.urgence',
  'e3/impact-alone.yaml': 'features.impact',
  'notifications/types-off.yaml': 'features.notification_preferences',
};

/** SQL that turns on the switches a run was asked for; a name with no switch divides by zero. */
export function switchSql(names: readonly string[] | undefined): string {
  return (names ?? [])
    .map(
      (name) =>
        `update public.app_settings set value = 'true' where key = 'features.${name}';\n` +
        `select 1 / count(*) from public.app_settings where key = 'features.${name}';\n`,
    )
    .join('');
}

/**
 * How long a flow may run. The campus flow starts the app and searches three times, about 3 minutes each; the gallery
 * flow swipes and shoots every screenful of three long pages.
 */
export function flowTimeoutMs(file: string): number {
  if (file === 'gallery.yaml') return 1_500_000;
  // The chained demo run holds seven scenes and nine sign-ins.
  if (file === 'demo/core-scenes.yaml') return 2_400_000;
  // The flow takes about 27 minutes: it waits past the server's early-arrival limit, then drives and dwells.
  if (file === 'tripday/geofence-arrival.yaml') return 2_100_000;
  // Three searches or five sign-ins take longer than the usual flow.
  return [
    'find/campus-separation.yaml',
    'requests/auto-withdraw.yaml',
    'e1/photo-and-car.yaml',
    'e4/double-blind.yaml',
    'find/post-pin-invited.yaml',
    'tripday/absent.yaml',
    // It waits for the matching job, which pg_cron runs every five minutes.
    'find/saved-search-alert.yaml',
  ].includes(file)
    ? 900_000
    : 600_000;
}

/**
 * The reset before each flow. The flows start today's trip and arrive within minutes of the reset, so it leaves 220 s
 * after it here; the demo's own reset leaves it later (tools/seed, demo.json).
 */
export const RESET_ARGS = [
  'tools/dev/lan-env.ts',
  process.execPath,
  'tools/seed/demo-reset.ts',
  '--target',
  'local',
  '--today-in',
  '220',
];

/**
 * The chained demo run reaches today's trip many minutes after its reset: 600 s keeps the trip open (it closes 5 min
 * after its planned arrival) and past its departure by then.
 */
export function resetArgs(file: string): string[] {
  // A late arrival needs a trip that left 59 minutes ago and whose promise has passed (its header).
  if (file === 'tripday/late-arrival.yaml') return [...RESET_ARGS.slice(0, -2), '--ago', '67'];
  return file === 'demo/core-scenes.yaml' ? [...RESET_ARGS.slice(0, -1), '600'] : RESET_ARGS;
}

/** The local stack's database pointed at the test map (test-map.ts); a reset empties the URLs again. */
export const MAP_SETTING_ARGS = [
  'exec',
  DB_CONTAINER,
  'psql',
  '-U',
  'postgres',
  '-d',
  'postgres',
  '-v',
  'ON_ERROR_STOP=1',
  '-c',
  Object.entries({
    'map.tiles_source': 'self',
    'map.tiles_url': `pmtiles://${TEST_MAP_URL}/test.pmtiles`,
    'map.glyphs_url': `${TEST_MAP_URL}/fonts`,
    'map.sprite_url': `${TEST_MAP_URL}/sprite`,
  })
    .map(
      ([key, value]) => `update public.app_settings set value = '"${value}"' where key = '${key}'`,
    )
    .join('; '),
];

/** A flow tagged nomap runs as it is, so "Map unavailable" stays covered. */
export function wantsMap(flow: Flow, map: Options['map']): boolean {
  return map !== undefined && !flow.tags.includes('nomap');
}

/** The shell loop run on the device: adb's recorder stops itself after three minutes, so it is started again. */
export function recordScript(folder: string): string {
  return (
    `mkdir -p ${folder}; for part in 1 2 3 4; do [ -e ${folder}/stop ] && break; ` +
    `screenrecord --time-limit 180 ${folder}/part-$part.mp4; done`
  );
}

export interface Flow {
  /** The path below e2e/maestro, with forward slashes. */
  file: string;
  tags: string[];
}

export interface Options {
  suite: string;
  /** The extras' switches (features.<name>) to turn on before every flow. */
  on?: string[];
  retry: 0 | 1;
  record: boolean;
  out: string;
  reset: boolean;
  minutes: number;
  part?: Part;
  /** The map to set after each reset: a run with no tile server draws no map otherwise. */
  map?: 'test';
  /** The device's font scale, put back after the one flow that needs 2.0. */
  fontScale: string;
}

/** One of the runs that share a suite side by side: every flow is in exactly one. */
export interface Part {
  number: number;
  of: number;
}

export interface Quarantined {
  flow: string;
  issue: number;
  date: string;
}

export interface Outcome {
  exitCode: 0 | 1;
  passed: string[];
  failed: string[];
  flaky: string[];
  /** Quarantined flows that failed. */
  quarantined: string[];
  /** Selected flows the deadline left unrun. */
  notRun: string[];
}

const fail = (message: string): never => {
  throw new Error(`maestro-run: ${message}`);
};

export function parseArgs(argv: string[]): Options {
  const options: Options = {
    suite: '',
    retry: 0,
    record: false,
    out: 'out',
    reset: false,
    minutes: 60,
    fontScale: '1.0',
  };
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i];
    if (name === '--record') {
      options.record = true;
      continue;
    }
    if (name === '--reset') {
      options.reset = true;
      continue;
    }
    const value = argv[++i] ?? '';
    if (name === '--suite' && /^[a-zA-Z0-9:-]+(\+[a-z_]+)*$/.test(value)) {
      const [suite = '', ...on] = value.split('+');
      options.suite = suite;
      if (on.length > 0) options.on = on;
    } else if (name === '--retry' && (value === '0' || value === '1'))
      options.retry = value === '1' ? 1 : 0;
    else if (name === '--out' && value !== '') options.out = value;
    else if (name === '--minutes' && /^[1-9][0-9]{0,2}$/.test(value))
      options.minutes = Number(value);
    else if (name === '--map' && value === 'test') options.map = value;
    else if (name === '--part' && /^[1-9]\/[1-9]$/.test(value)) {
      const [number, of] = value.split('/').map(Number) as [number, number];
      if (number > of) fail(`no such part: ${value}`);
      options.part = { number, of };
    } else if (name === '--font-scale' && /^[12]\.[0-9]$/.test(value)) options.fontScale = value;
    else fail(`unknown argument or value: ${String(name)} ${value}`);
  }
  if (options.suite === '') fail('name the suite: --suite <tag>');
  // Only a reset run writes to the database, so without it the switches would stay off.
  if (options.on !== undefined && !options.reset) fail('switches need --reset');
  return options;
}

/** Every flow below `folder` except the sub-flows of common/ and the workspace file, with its header's tags. */
export function readFlows(folder: string): Flow[] {
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter(
      (file) =>
        /\.ya?ml$/.test(file) &&
        !file.startsWith('common/') &&
        file !== 'config.yaml' &&
        file !== 'quarantine.yaml',
    )
    .sort()
    .map((file) => {
      if (file.endsWith('.yml')) fail(`${file}: a flow is named .yaml`);
      const [header] = parseAllDocuments(readFileSync(join(folder, file), 'utf8'));
      if (header === undefined || header.errors.length > 0) fail(`${file}: unreadable header`);
      const tags = (header?.toJS() as { tags?: unknown } | undefined)?.tags ?? [];
      if (!Array.isArray(tags)) fail(`${file}: tags must be a list`);
      return { file, tags: (tags as unknown[]).map(String) };
    });
}

export function parseQuarantine(text: string, flows: readonly Flow[]): Quarantined[] {
  const document = parse(text) as { quarantine?: unknown } | null;
  const list = document?.quarantine;
  if (!Array.isArray(list)) return fail('quarantine.yaml must hold a list named quarantine');
  if (list.length > MAX_QUARANTINED)
    fail(`at most ${String(MAX_QUARANTINED)} flows may be in quarantine (09 §4.11)`);
  return list.map((entry: unknown) => {
    const { flow, issue, date } = (entry ?? {}) as Partial<Record<keyof Quarantined, unknown>>;
    if (
      typeof flow !== 'string' ||
      typeof issue !== 'number' ||
      !Number.isInteger(issue) ||
      issue < 1 ||
      typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    )
      return fail('a quarantine entry is { flow, issue, date: yyyy-mm-dd }');
    if (!flows.some((f) => f.file === flow)) fail(`quarantine.yaml names no flow: ${flow}`);
    return { flow, issue, date };
  });
}

/** A part's flows: FIRST at the front, then dealt out in turn. */
export function partFlows(flows: readonly Flow[], part: Part): Flow[] {
  const rank = (f: Flow): number => FIRST.indexOf(f.file) + 1 || FIRST.length + 1;
  return [...flows]
    .sort((a, b) => rank(a) - rank(b))
    .filter((_, i) => i % part.of === part.number - 1);
}

/** Where a passing flow's video is kept for the demo, one folder per scene it is tagged with (B111). */
export function sceneVideos(flow: Flow, attempt: string): string[] {
  // The chained demo run outlasts the recording (recordScript): its film is no scene's clip.
  if (flow.tags.includes('demo-chain')) return [];
  return flow.tags.flatMap((tag) => {
    const scene = /^scene:(DS-[A-Za-z0-9-]+)$/.exec(tag)?.[1];
    return scene === undefined ? [] : [`scenes/${scene}/${attempt}`];
  });
}

export function runSuite(input: {
  flows: readonly Flow[];
  suite: string;
  retry: 0 | 1;
  quarantine: readonly Quarantined[];
  part?: Part;
  /** One run of a flow; true when it passed, 'crashed' when the app died or hung under it, which is never run again. */
  attempt: (file: string, number: number) => boolean | 'crashed';
  timeIsUp?: () => boolean;
  /** Called after each flow with what is known so far, so a cancelled job still leaves a report. */
  report?: (outcome: Outcome) => void;
}): Outcome {
  const tagged = input.flows.filter((f) => f.tags.includes(input.suite));
  const selected = input.part === undefined ? tagged : partFlows(tagged, input.part);
  // A part may hold nothing (a one-flow suite in two parts); a tag no flow carries is a mistake.
  if (tagged.length === 0) fail(`no flow is tagged ${input.suite}`);
  const outcome: Outcome = {
    exitCode: 0,
    passed: [],
    failed: [],
    flaky: [],
    quarantined: [],
    notRun: [],
  };
  for (const { file } of selected) {
    if (input.timeIsUp?.() === true) {
      outcome.notRun.push(file);
      outcome.exitCode = 1;
      continue;
    }
    const first = input.attempt(file, 1);
    let passed = first === true;
    // A second try could turn a crash of the app into a pass.
    if (first === false && input.retry === 1 && input.timeIsUp?.() !== true) {
      passed = input.attempt(file, 2) === true;
      if (passed) outcome.flaky.push(file);
    }
    if (passed) outcome.passed.push(file);
    else if (input.quarantine.some((q) => q.flow === file)) outcome.quarantined.push(file);
    else {
      outcome.failed.push(file);
      outcome.exitCode = 1;
    }
    input.report?.(outcome);
  }
  input.report?.(outcome);
  return outcome;
}

// The process, adb and Maestro wiring, which only a run on an emulator proves.
/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const folder = join(repoRoot, 'e2e/maestro');
  const files = readFlows(folder);
  const quarantine = parseQuarantine(readFileSync(join(folder, 'quarantine.yaml'), 'utf8'), files);
  const sweepRows = (): ReturnType<typeof parseSweepRows> => parseSweepRows(psql(SWEEP_SQL).trim());
  // The sweep's flows are one find-01 for each campus, not the tagged files.
  const flows = options.suite === 'sweep' ? sweepFlows(sweepRows()) : files;
  async function maestroBinary(): Promise<string> {
    const given = process.env['MAESTRO_BIN'];
    if (given !== undefined && given !== '') return given;
    return installMaestro(join(homedir(), '.cache', 'cousj-tools', `maestro-${MAESTRO.version}`), {
      exists: existsSync,
      download: async (url) => {
        const response = await fetch(url);
        return { status: response.status, data: new Uint8Array(await response.arrayBuffer()) };
      },
      mkdir: (path) => {
        mkdirSync(path, { recursive: true });
      },
      writeFile: (path, data) => {
        writeFileSync(path, data);
      },
      unzip: (zip, dir) => spawnSync('unzip', ['-q', zip, '-d', dir], { stdio: 'inherit' }).status,
    });
  }
  const maestro = await maestroBinary();
  const out = resolve(options.out);
  for (const name of ['junit', 'debug', 'video', 'screenshots', 'crash'])
    mkdirSync(join(out, name), { recursive: true });
  const adb = (args: string[]): boolean =>
    spawnSync('adb', args, { stdio: 'inherit', timeout: 120_000 }).status === 0;
  // With no adb, or a failing one, the output is empty and adb's own message goes to the log.
  const adbText = (args: string[]): string => {
    const { stdout } = spawnSync('adb', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
      timeout: 120_000,
    });
    return typeof stdout === 'string' ? stdout : '';
  };
  const device: DeviceLink = {
    list: () => adbText(['reverse', '--list']),
    add: (remote, local) => adb(['reverse', remote, local]),
    metro: () =>
      spawnSync('curl', ['-sf', '--max-time', '10', 'http://127.0.0.1:8081/status'], {
        stdio: 'ignore',
      }).status === 0,
    say: (line) => {
      console.error(`maestro-run: ${line}`);
    },
  };
  // What the run started with: a dropped device connection loses them.
  const forwards = forwardsOf(adbText(['reverse', '--list']));
  device.say(baseline(forwards));
  const fontScale = (value: string): boolean =>
    adb(['shell', 'settings', 'put', 'system', 'font_scale', value]);

  const screen: Screen = {
    windows: () => adbText(['shell', 'dumpsys', 'window', 'windows']),
    tree: () => {
      // Removed first: a dump that fails must not leave the last one to be read.
      adbText(['shell', 'rm', '-f', '/sdcard/window.xml']);
      adbText(['shell', 'uiautomator', 'dump', '/sdcard/window.xml']);
      return adbText(['shell', 'cat', '/sdcard/window.xml']);
    },
    tap: (x, y) => {
      adb(['shell', 'input', 'tap', String(x), String(y)]);
    },
    pause: (ms) => {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    },
    say: device.say,
  };

  // For the summary: the app's crashes and hangs, and each System UI dialog met.
  const crashes: string[] = [];
  const attempt = (file: string, number: number): boolean | 'crashed' => {
    const { path, campus } = splitSweepFile(file);
    const name = `${file.replace(/\.yaml/, '').replaceAll(/[/#]/g, '-')}-${String(number)}`;
    // Through lan-env, as dev:up starts the stack: the reset restarts services that read the issuer.
    if (
      options.reset &&
      spawnSync(process.execPath, resetArgs(file), {
        cwd: repoRoot,
        stdio: 'inherit',
        timeout: 600_000,
      }).status !== 0
    ) {
      console.error(`maestro-run: the demo reset before ${name} failed`);
      return false;
    }
    const prepare = campus === undefined ? flowSql(path) : SWEEP_PREPARE_SQL;
    const sql = switchSql(options.on) + (prepare ?? '');
    if (options.reset && sql !== '') {
      try {
        psql(sql);
      } catch {
        console.error(`maestro-run: the SQL step before ${name} failed`);
        return false;
      }
    }
    if (
      wantsMap(flows.find((f) => f.file === file) ?? { file, tags: [] }, options.map) &&
      spawnSync('docker', MAP_SETTING_ARGS, { stdio: 'inherit', timeout: 60_000 }).status !== 0
    ) {
      console.error(`maestro-run: the map setting before ${name} failed`);
      return false;
    }
    // A device that dropped needs a moment; then its forwards are put back. The flow still runs and judges itself.
    if (!adb(['wait-for-device'])) device.say('no device answered adb wait-for-device');
    healDevice(forwards, device);
    // A hang of the app has been recorded by now: its process and dialog go, so the emulator's own can be answered.
    adb(['shell', 'am', 'force-stop', 'app.cousj.dev']);
    const dialog = closeSystemUiDialog(screen);
    if (dialog !== 'none') crashes.push(`System UI dialog ${dialog} before ${name}`);
    if (!adb(['logcat', '-b', 'events', '-c'])) device.say('the event log could not be cleared');
    if (!adb(CLEAR_BROWSER)) {
      console.error(`maestro-run: the browser could not be cleared before ${name}`);
      return false;
    }
    // a11y/font-scale-2 leaves the scale to its caller (its header): without this it passes at 1.0.
    const large = file === 'a11y/font-scale-2.yaml';
    if (large && !fontScale('2.0')) return false;
    const remote = `/sdcard/rec/${name}`;
    if (options.record)
      spawn('adb', ['shell', recordScript(remote)], { stdio: 'ignore', detached: true }).unref();
    // Read after the reset, which dates the trips.
    let values: Record<string, string>;
    try {
      const row = campus === undefined ? undefined : sweepRows().find((r) => r.campus === campus);
      if (campus !== undefined && row === undefined)
        throw new Error(`${campus} is no active campus now`);
      values = row === undefined ? flowEnv(path, new Date()) : sweepEnv(row, new Date());
    } catch (error) {
      console.error(`maestro-run: ${name}: ${String(error)}`);
      return false;
    }
    const link = LINK_FLOWS.includes(path)
      ? spawn(process.execPath, [join(repoRoot, 'tools/ci/link-cut.ts')], { stdio: 'inherit' })
      : undefined;
    if (link !== undefined) values = { ...values, LINK_URL };
    const given = Object.entries(values).flatMap(([k, v]) => ['-e', `${k}=${v}`]);
    const crashFile = join(out, 'crash', `${name}.txt`);
    const result = spawnSync(
      process.execPath,
      [
        join(repoRoot, 'tools/ci/maestro-crash.ts'),
        crashFile,
        maestro,
        'test',
        ...given,
        '--format',
        'junit',
        '--output',
        join(out, 'junit', `${name}.xml`),
        '--debug-output',
        join(out, 'debug', name),
        // Without this Maestro writes under a hidden .maestro folder, which the artifact upload drops.
        '--flatten-debug-output',
        join(folder, path),
      ],
      // takeScreenshot writes into the debug folder, or relative to this one when there is none.
      {
        cwd: join(out, 'screenshots'),
        env: maestroEnv(process.env),
        stdio: 'inherit',
        timeout: flowTimeoutMs(path),
      },
    );
    if (large) fontScale(options.fontScale);
    if (link !== undefined) {
      link.kill();
      // Whatever the flow did, the next one finds the gateway running (it fails, harmlessly, when it was not paused).
      spawnSync('docker', ['unpause', API_CONTAINER], { stdio: 'ignore', timeout: 60_000 });
    }
    if (options.record) {
      // The stop mark ends the loop; SIGINT lets the running part close its file, then it is pulled.
      adb([
        'shell',
        `touch ${remote}/stop; pkill -INT screenrecord; while pgrep screenrecord >/dev/null; do sleep 1; done`,
      ]);
      const video = join(out, 'video', name);
      if (!adb(['pull', remote, video])) console.error(`maestro-run: no video of ${name}`);
      else if (result.status === 0 && readdirSync(video).some((f) => f.endsWith('.mp4')))
        for (const kept of sceneVideos(
          flows.find((f) => f.file === file) ?? { file, tags: [] },
          name,
        ))
          try {
            cpSync(video, join(out, kept), { recursive: true });
          } catch (error) {
            // A clip is a spare: a full disk must not stop the flows still to run.
            console.error(`maestro-run: the scene video of ${name} was not kept: ${String(error)}`);
          }
    }
    // Read before the next attempt clears the app, and with it the dialog.
    if (
      result.status !== CRASHED &&
      (anrLogged(adbText(['logcat', '-b', 'events', '-d', '-s', 'am_anr'])) ||
        appHangs(screen.windows()))
    ) {
      crashes.push(`NOT RESPONDING the app in ${file}`);
      return 'crashed';
    }
    if (result.status !== CRASHED) return result.status === 0;
    crashes.push(`CRASHED the app in ${file} (crash/${name}.txt)`);
    return 'crashed';
  };

  const summary = (outcome: Outcome): string =>
    [
      `Suite ${[options.suite, ...(options.on ?? [])].join('+')}: ${String(outcome.passed.length)} passed, ${String(outcome.failed.length)} failed`,
      ...crashes,
      ...outcome.failed.map((f) => `FAILED ${f}`),
      ...outcome.notRun.map((f) => `NOT RUN ${f} (out of time)`),
      ...outcome.flaky.map((f) => `FLAKY ${f} (passed on the second run)`),
      ...outcome.quarantined.map((f) => `QUARANTINED ${f} (failed)`),
    ].join('\n');
  const tagged = flows.filter((f) => f.tags.includes(options.suite));
  const mine = options.part === undefined ? tagged : partFlows(tagged, options.part);
  console.log(`maestro-run: ${mine.map((f) => f.file).join(', ')}`);
  const deadline = Date.now() + options.minutes * 60_000;
  const outcome = runSuite({
    flows,
    suite: options.suite,
    retry: options.retry,
    quarantine,
    ...(options.part === undefined ? {} : { part: options.part }),
    attempt,
    timeIsUp: () => Date.now() >= deadline,
    report: (so) => {
      writeFileSync(join(out, 'flaky.json'), `${JSON.stringify(so, null, 2)}\n`);
    },
  });
  console.log(summary(outcome));
  const page = process.env['GITHUB_STEP_SUMMARY'];
  if (page !== undefined)
    appendFileSync(page, `### Android flows\n\n\`\`\`\n${summary(outcome)}\n\`\`\`\n`);
  process.exitCode = outcome.exitCode;
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
