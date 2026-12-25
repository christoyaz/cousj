// B101 part 2: plants (and removes) fictitious live-location sessions on the LOCAL database for the live fan-out
// load (load/k6/live.js), the way tools/realtime/user-topic.int.test.ts plants one: per session a trip of a demo driver
// that has started, three confirmed seats of demo members and the trip's active live session, all written as the
// owner (the app's own start needs a started trip, a consent and a phone). `node tools/load/live.ts plant --tokens
// <file> --out <file>` reads the members from the token file of tools/load/tokens.ts and writes the sessions' file
// for the runner; `node tools/load/live.ts undo --live <file>` deletes what was planted and puts the flag back.
// One plant at a time: undo each plant before the next (a second plant would save the flag the first turned on).
// Local only: it speaks to the database container of the local stack and to nothing else. Fictitious members only.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { DB_CONTAINER } from '../checks/lib/containers.ts';
import { read } from '../checks/lib/repo.ts';
import { assertOutsideRepository, writePrivate } from './paths.ts';
import { personaNames } from './tokens.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_SESSIONS = 40;

export function uuidOf(value: string): string {
  // The value is never echoed: it may be an e-mail or a piece of a token.
  if (!UUID.test(value)) throw new Error('not a uuid');
  return value;
}

export interface Member {
  user: string;
  id: string;
  driver: boolean;
}
export interface Session {
  driver: Member;
  riders: Member[];
}

/** One driver and three riders per session; nobody twice; as many sessions as the members allow, at most `wanted`. */
export function allocate(members: readonly Member[], wanted: number): Session[] {
  const drivers = members.filter((m) => m.driver);
  const riders = members.filter((m) => !m.driver);
  const count = Math.min(wanted, drivers.length, Math.floor(riders.length / 3));
  if (count < 1)
    throw new Error('no session can be made from these members (needs a driver and three riders)');
  return Array.from({ length: count }, (_, i) => ({
    driver: drivers[i] as Member,
    riders: riders.slice(i * 3, i * 3 + 3),
  }));
}

export interface LiveArgs {
  command: 'plant' | 'undo';
  tokens: string;
  live: string;
  sessions: number;
}

export function parseLiveArgs(argv: readonly string[]): LiveArgs {
  const command = argv[0];
  if (command !== 'plant' && command !== 'undo') throw new Error('command is plant or undo');
  let tokens = '';
  let live = '';
  let typed = '7';
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--tokens') tokens = argv[(i += 1)] ?? '';
    else if (arg === '--out' || arg === '--live') live = argv[(i += 1)] ?? '';
    else if (arg === '--sessions') typed = argv[(i += 1)] ?? '';
    else throw new Error(`unknown argument ${String(arg)}`);
  }
  // Read as typed: Number() would take 1e1, 0x5 or a padded value.
  const sessions = /^[1-9]\d{0,2}$/.test(typed) ? Number(typed) : 0;
  if (command === 'plant' && tokens === '') throw new Error('plant needs --tokens <file>');
  if (command === 'plant' && live === '') throw new Error('plant needs --out <file>');
  if (command === 'undo' && live === '') throw new Error('undo needs --live <file>');
  if (!Number.isInteger(sessions) || sessions < 1 || sessions > MAX_SESSIONS) {
    throw new Error(`--sessions is a whole number from 1 to ${String(MAX_SESSIONS)}`);
  }
  return { command, tokens, live, sessions };
}

/** The live-location feature flag on (the join checks it); the planter reads the old value first and undo puts it back. */
export const FLAG_ON_SQL =
  "update public.app_settings set value = 'true'::jsonb where key = 'features.live_location';\n";

export interface Ids {
  trip: string;
  session: string;
  bookings: [string, string, string];
}

/** The owner's SQL for one session: the trip (a day ahead of the demo's own), three seats, the active session. */
export function plantSql(session: Session, ids: Ids): string {
  const driver = uuidOf(session.driver.id);
  const seats = session.riders.map(
    (rider, i) => `('${uuidOf(ids.bookings[i] ?? '')}', '${uuidOf(rider.id)}')`,
  );
  return `insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, window_end_at, seats_total)
select '${uuidOf(ids.trip)}', d.day, '${driver}', c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik',
  (d.day + time '06:00') at time zone 'Asia/Beirut', (d.day + time '06:40') at time zone 'Asia/Beirut',
  (d.day + time '07:10') at time zone 'Asia/Beirut', 3
from public.campuses as c, (select (now() at time zone 'Asia/Beirut')::date + 12 as day) as d where c.code = 'CST';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  edit_seq_seen)
select s.id::uuid, t.id, s.rider::uuid, t.driver_id, 'confirmed', 'Kaslik', t.departure_at, t.window_end_at, 1
from (values ${seats.join(', ')}) as s (id, rider), public.trips as t where t.id = '${ids.trip}';
update public.trips set status = 'in_progress', started_at = now(), driver_started_at = now() where id = '${ids.trip}';
insert into public.live_sessions (id, trip_id, driver_id, consent_version, started_at, expires_at)
values ('${uuidOf(ids.session)}', '${ids.trip}', '${driver}', 'live_location@v2', now(), now() + interval '3 hours');
`;
}

/** The flag's old value, put back exactly as it was: only `true` or `false`, never a guess. */
export function restoredFlag(saved: string): 'true' | 'false' {
  if (saved === 'true' || saved === 'false') return saved;
  throw new Error(
    'undo: the saved flag value is not true or false; fix the file or set the flag by hand',
  );
}

/** A sessions file that exists holds the ids of an earlier plant: planting over it would lose the way to undo it. */
export function assertFreshFile(
  path: string,
  exists: (path: string) => boolean = existsSync,
): void {
  if (exists(path))
    throw new Error(
      `the sessions file already exists (undo it first, or choose another file): ${path}`,
    );
}

/** The planter writes to the local stack's database container: never to another machine's Docker. */
export function assertLocalDocker(env: Record<string, string | undefined>): void {
  if ((env['DOCKER_HOST'] ?? '') !== '' || (env['DOCKER_CONTEXT'] ?? '') !== '')
    throw new Error('live: the local Docker daemon only (unset DOCKER_HOST and DOCKER_CONTEXT)');
}

export function undoSql(planted: readonly { trip: string; session: string }[]): string {
  if (planted.length === 0) throw new Error('undo: nothing to remove');
  const sessions = planted.map((p) => `'${uuidOf(p.session)}'`).join(', ');
  const trips = planted.map((p) => `'${uuidOf(p.trip)}'`).join(', ');
  const topics = planted
    .flatMap((p) => [`live:${uuidOf(p.session)}`, `trip:${uuidOf(p.trip)}`])
    .map((t) => `'${t}'`)
    .join(', ');
  return `delete from realtime.messages where topic in (${topics});
delete from public.live_sessions where id in (${sessions});
delete from public.bookings where trip_id in (${trips});
delete from public.trips where id in (${trips});
`;
}

/** The `docker` arguments of a database call: the local stack's container, on this machine's own Docker context. */
export function psqlArgs(): string[] {
  return [
    '--context',
    'default',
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
  ];
}

/** The one place a file's text is parsed: a failure says what failed, never a piece of the file (a token, an e-mail). */
function parseJson(text: string, message: string): unknown {
  let value: unknown;
  let parsed = true;
  try {
    value = JSON.parse(text);
  } catch {
    parsed = false;
  }
  if (!parsed) throw new Error(message);
  return value;
}

/** A member's account id: the `sub` of the token (GoTrue's own, which can differ from the fixture's). */
function subOf(token: string): string {
  const body = token.split('.')[1] ?? '';
  const claims = parseJson(
    Buffer.from(body, 'base64url').toString('utf8'),
    'a token cannot be read',
  ) as { sub: string };
  return claims.sub;
}

/** The database call: no shell, all three pipes held, and a failure shows the exit status alone (never the server's words). */
export function runPsql(script: string, run: typeof execFileSync = execFileSync): string {
  let answer = '';
  let status = 'unknown';
  let failed = false;
  try {
    answer = run('docker', psqlArgs(), {
      input: script,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 120_000,
    });
  } catch (error) {
    failed = true;
    const code = (error as { status?: unknown }).status;
    if (typeof code === 'number') status = String(code);
  }
  if (failed) throw new Error(`the database call failed (exit status ${status})`);
  return answer.trim();
}

interface LiveFile {
  flag: string;
  sessions: { session: string; trip: string; driver: string; riders: string[] }[];
}

/** What the planter touches, so a test can replace the database, the files and the ids. */
export interface LiveDeps {
  env: Record<string, string | undefined>;
  psql: (script: string) => string;
  readText: (path: string) => string;
  writePrivate: (path: string, text: string) => void;
  exists: (path: string) => boolean;
  uuid: () => string;
  out: (text: string) => void;
  /** The names of the fictitious demo members that may be planted (staff and refused personas are not among them). */
  allowed: () => readonly string[];
}

export function plant(args: LiveArgs, deps: LiveDeps): void {
  assertLocalDocker(deps.env);
  const liveFile = assertOutsideRepository(args.live, 'the sessions file');
  assertFreshFile(liveFile, deps.exists);
  const tokensFile = assertOutsideRepository(args.tokens, 'the token file');
  const rows = parseJson(deps.readText(tokensFile), 'the token file is not valid JSON') as {
    user: string;
    token: string;
  }[];
  const demo = JSON.parse(deps.readText('supabase/seed/demo.json')) as { drivers: string[] };
  const members = rows.map((r) => ({
    user: r.user,
    id: subOf(r.token),
    driver: demo.drivers.includes(r.user),
  }));
  const allowed = deps.allowed();
  if (members.some((m) => !allowed.includes(m.user)))
    throw new Error('a token file member is not a fictitious demo member');
  if (
    new Set(members.map((m) => m.user)).size !== members.length ||
    new Set(members.map((m) => m.id)).size !== members.length
  )
    throw new Error('a member is in the token file twice');
  const sessions = allocate(members, args.sessions);
  // The old value is checked now: an undo that could not put it back would leave the rows behind.
  const flag = restoredFlag(
    deps.psql(`select value::text from public.app_settings where key = 'features.live_location';`),
  );
  const file: LiveFile = { flag, sessions: [] };
  let sql = FLAG_ON_SQL;
  for (const s of sessions) {
    const ids: Ids = {
      trip: deps.uuid(),
      session: deps.uuid(),
      bookings: [deps.uuid(), deps.uuid(), deps.uuid()],
    };
    sql += plantSql(s, ids);
    file.sessions.push({
      session: ids.session,
      trip: ids.trip,
      driver: s.driver.user,
      riders: s.riders.map((r) => r.user),
    });
  }
  // The ids are written first: a session planted without its file could not be undone.
  deps.writePrivate(liveFile, JSON.stringify(file));
  deps.psql(`begin;\n${sql}commit;\n`);
  // One plant at a time: a second plant saves the flag the first one turned on, and the undos would not restore it.
  deps.out(
    `live: ${String(sessions.length)} fictitious live sessions planted on the local database; undo them before the next plant\n`,
  );
}

export function undo(args: LiveArgs, deps: LiveDeps): void {
  assertLocalDocker(deps.env);
  const liveFile = assertOutsideRepository(args.live, 'the sessions file');
  const file = parseJson(
    deps.readText(liveFile),
    'the sessions file is not valid JSON',
  ) as LiveFile;
  const restore = restoredFlag(file.flag);
  deps.psql(
    `begin;\n${undoSql(file.sessions)}update public.app_settings set value = '${restore}'::jsonb where key = 'features.live_location';\ncommit;\n`,
  );
  deps.out(
    `live: ${String(file.sessions.length)} sessions removed, the flag put back; delete the sessions file\n`,
  );
}

export function realDeps(run: typeof execFileSync = execFileSync): LiveDeps {
  return {
    env: process.env,
    psql: (script) => runPsql(script, run),
    readText: (path) =>
      path === 'supabase/seed/demo.json' ? read(path) : readFileSync(path, 'utf8'),
    writePrivate,
    exists: existsSync,
    uuid: randomUUID,
    out: (text) => process.stdout.write(text),
    allowed: () => personaNames(1000),
  };
}

if (import.meta.main) {
  try {
    const args = parseLiveArgs(process.argv.slice(2));
    if (args.command === 'plant') plant(args, realDeps());
    else undo(args, realDeps());
  } catch (error) {
    process.stderr.write(`live: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
