// B33 part 4 (design 03 §1.3, §1.4, §1.8, §5, §8.8 T-RACE; 09 §4.4): the races pgTAP cannot run, live against the
// local database with two to twenty-one sessions at once. Each session is a psql process held open on the database
// container, so a call can run inside an open transaction while another session's call waits on its locks. No sleep
// decides an order: a session is let go only once pg_stat_activity shows the other one waiting on a lock. Proven
// here: two calls on one request (accept twice, accept and withdraw, accept and decline) leave one winner and the
// loser its 03 §1.3 code; two accepts on a trip's last seat leave one seat_unavailable, and twenty at once leave one
// booking and nineteen seat_unavailable (T-RACE-1, 08 PT-BIZ-01); one accept sent twice with one client_request_id
// leaves one booking and two identical answers (T-RACE-2, 03 §1.4); two drivers accepting one passenger's two
// sibling requests at once leave one booking, the other withdrawn and answered invalid_state (T-RACE-3); two members
// accepting each other's requests crosswise never deadlock (03 §1.8 level 4, ascending id); publishing and an accept
// that lengthens a from-campus window are serialised by the driver's lock, so the trips exclusion's 23P01 never
// reaches either caller (without that lock the accept meets the 23P01 and maps it to booking_conflict with field
// request_id: the planted-fault run of part 4); and the minute tick (B31 part 1d's private.job_trip_tick) skips a
// request an accept holds (FOR UPDATE SKIP LOCKED), while an accept that meets a request the tick has expired waits,
// then answers invalid_state with the state expired.
// Fictitious members (ids b33a0000-…, e-mails on .test) and everything the suite writes are removed before and after
// (cleanUp, below), so the pgTAP suite finds the database as it was, but for the minute tick's job_runs rows (harmless:
// pg_cron writes one a minute anyway, and the pgTAP files compare with a baseline). Needs the local stack.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DB_CONTAINER, psql } from '../security/db.ts';
import { withoutScheduledJobs } from './scheduled-jobs.ts';

const END = '@@B33-END@@';
const id = (n: number): string => `b33a0000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
const member = (n: number): string => id(n);
const trip = (n: number): string => id(1000 + n);
const request = (n: number): string => id(2000 + n);
const quote = (n: number): string => id(3000 + n);
const MEMBERS = Array.from({ length: 55 }, (_, i) => member(i + 1));

/** One database session held open: each run() sends SQL and resolves with its output once it has finished. */
class Session {
  private readonly proc: ChildProcessWithoutNullStreams;
  private out = '';
  private err = '';
  private waiting: ((text: string, error: string) => void) | null = null;
  readonly name: string;

  constructor(name: string) {
    this.name = name;
    this.proc = spawn('docker', [
      'exec',
      '-i',
      DB_CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-qAtX',
    ]);
    this.proc.stdout.setEncoding('utf8');
    this.proc.stderr.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk: string) => {
      this.out += chunk;
      this.settle();
    });
    this.proc.stderr.on('data', (chunk: string) => {
      this.err += chunk;
      this.settle();
    });
  }

  /** The two pipes arrive in either order, so a run is over only once the marker has come through both. */
  private settle(): void {
    const at = this.out.indexOf(END);
    const errAt = this.err.indexOf(END);
    if (at < 0 || errAt < 0 || this.waiting === null) return;
    const text = this.out.slice(0, at).trim();
    const error = this.err.slice(0, errAt).trim();
    this.out = this.out.slice(at + END.length).replace(/^\r?\n/, '');
    this.err = this.err.slice(errAt + END.length).replace(/^\r?\n/, '');
    const done = this.waiting;
    this.waiting = null;
    done(text, error);
  }

  /** Sends SQL; resolves with what it printed. A database error is a test fault here, so it rejects. */
  run(sql: string): Promise<string> {
    if (this.waiting !== null) throw new Error(`${this.name}: a run is still pending`);
    return new Promise((resolve, reject) => {
      this.waiting = (text, error) => {
        if (error !== '') reject(new Error(`${this.name}: ${error}`));
        else resolve(text);
      };
      this.proc.stdin.write(`${sql}\n\\warn ${END}\n\\echo ${END}\n`);
    });
  }

  /** Opens a transaction as the member, its application_name set so pg_stat_activity can find it. */
  async begin(uid: string): Promise<void> {
    await this.run(`set application_name = 'b33-race-${this.name}';
create or replace function pg_temp.try(p_sql text) returns jsonb language plpgsql as $f$
declare v jsonb; v_state text; v_message text; v_detail text;
begin
  execute p_sql into v;
  return jsonb_build_object('ok', v);
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
  return jsonb_build_object('state', v_state, 'message', v_message,
    'detail', case when v_detail ~ '^\\s*\\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
end $f$;
grant execute on function pg_temp.try(text) to authenticated;
begin;
select set_config('request.jwt.claims', json_build_object('sub', '${uid}', 'role', 'authenticated')::text, true);
set local role authenticated;`);
  }

  /** Opens a transaction as the owner, as pg_cron runs the minute tick (03 §6). */
  async beginOwner(): Promise<void> {
    await this.run(`set application_name = 'b33-race-${this.name}';
begin;`);
  }

  /** Runs one call as the member inside the open transaction: {"ok": …} or {state, message, detail}. */
  async call(sql: string): Promise<Record<string, unknown>> {
    const text = await this.run(`select pg_temp.try(${dollar(sql)});`);
    return JSON.parse(text) as Record<string, unknown>;
  }

  async commit(): Promise<void> {
    await this.run('commit;');
  }

  /** Ends the session: its open transaction rolls back when psql exits. */
  async close(): Promise<void> {
    if (this.proc.exitCode !== null) return;
    const exited = new Promise((resolve) => this.proc.once('exit', resolve));
    this.proc.stdin.end();
    const timer = setTimeout(() => this.proc.kill(), 5_000);
    await exited;
    clearTimeout(timer);
  }
}

const dollar = (sql: string): string => `$q$${sql}$q$`;

/**
 * Waits until the session is waiting on a lock (10 s at most, under the test's timeout) and returns that wait as
 * 'Lock/<wait_event>' (advisory for the member locks, transactionid or tuple for a row another session holds), or
 * 'settled' when its call finished without waiting: each case then asserts the wait it expects.
 */
async function waitingOnLock(name: string, pending?: Promise<unknown>): Promise<string> {
  const call = { settled: false };
  void pending?.then(
    () => (call.settled = true),
    () => (call.settled = true),
  );
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (call.settled) return 'settled';
    const wait = psql(
      `select coalesce((select wait_event_type || '/' || wait_event from pg_catalog.pg_stat_activity
        where application_name = 'b33-race-${name}' and wait_event_type = 'Lock'), '-');`,
    ).trim();
    if (wait !== '-') return wait;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`${name} never waited on a lock within 10 s`);
}

const outcome = (r: Record<string, unknown>): string => {
  if ('ok' in r) {
    const ok = r['ok'] as Record<string, unknown>;
    const word = ok['outcome'] ?? ok['status'];
    return typeof word === 'string' ? word : 'ok';
  }
  return typeof r['message'] === 'string' ? r['message'] : 'unknown';
};

const accept = (req: string, q: string, key?: string): string =>
  key === undefined
    ? `select public.accept_ride_request('${req}', '${q}')`
    : `select public.accept_ride_request('${req}', '${q}', p_client_request_id => '${key}')`;

// The owner's set-up: members, trips with their two stops, pending requests and their insert quotes.
const ownerSql = {
  members: (): string => `
insert into auth.users (id, email, raw_app_meta_data)
select m, 'race-' || right(m::text, 4) || '@race.demo.usj.test', '{"provider": "keycloak"}'
from unnest(array[${MEMBERS.map((m) => `'${m}'::uuid`).join(', ')}]) as m
where not exists (select 1 from auth.users as u where u.id = m);
insert into public.profiles (id, first_name, last_name, badge)
select u.id, 'Race', 'Member ' || right(u.id::text, 2), 'student' from auth.users as u
where u.id::text like 'b33a0000-%' and not exists (select 1 from public.profiles as p where p.id = u.id);
insert into public.profile_private (user_id, account_status, onboarded_at, badge_source)
select u.id, 'active', now() - interval '30 days', 'idp_role' from auth.users as u
where u.id::text like 'b33a0000-%' and not exists (select 1 from public.profile_private as p where p.user_id = u.id);
insert into public.attestations (user_id, kind, text_version)
select u.id, 'age_18_plus', 'age_18_plus@v1' from auth.users as u
where u.id::text like 'b33a0000-%' and not exists (select 1 from public.attestations as a where a.user_id = u.id and a.kind = 'age_18_plus');
insert into public.attestations (user_id, kind, text_version, valid_until)
select u.id, 'driver_licence_insurance', 'driver_licence_insurance@v1', now() + interval '12 months' from auth.users as u
where u.id::text like 'b33a0000-%'
  and not exists (select 1 from public.attestations as a where a.user_id = u.id and a.kind = 'driver_licence_insurance');
insert into public.consents (user_id, purpose, action, text_version)
select u.id, 'live_location', 'grant', 'live_location@v2' from auth.users as u
where u.id::text like 'b33a0000-%'
  and not exists (select 1 from public.consents as c where c.user_id = u.id and c.purpose = 'live_location');`,
  // A trip to (or from) CST p_days ahead at a Beirut time, with its start and its end.
  trip: (
    n: number,
    driver: string,
    direction: 'to_campus' | 'from_campus',
    days: number,
    dep: string,
    seats = 3,
  ): string => `
with d as (select ((now() at time zone 'Asia/Beirut')::date + ${String(days)} + time '${dep}') at time zone 'Asia/Beirut' as dep),
c as (select * from public.campuses where code = 'CST')
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_version)
select '${trip(n)}', (d.dep at time zone 'Asia/Beirut')::date, '${driver}', c.id, '${direction}',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', d.dep,
  ${direction === 'to_campus' ? `d.dep + interval '40 minutes'` : 'null'}, d.dep + interval '25 minutes',
  d.dep + interval '${direction === 'to_campus' ? '70' : '55'} minutes', ${String(seats)}, 1
from d, c;
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select t.id, 0, 'origin'::public.stop_kind, null::uuid, case when t.direction = 'to_campus' then t.home_pin else c.location end,
  case when t.direction = 'to_campus' then t.home_label else c.short_name end, t.departure_at
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id = '${trip(n)}'
union all
select t.id, 1, 'destination', null, case when t.direction = 'to_campus' then c.location else t.home_pin end,
  case when t.direction = 'to_campus' then c.short_name else t.home_label end, t.planned_arrival_at
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id = '${trip(n)}';`,
  // A pending request of p_passenger on trip n, and its insert quote ending p_end minutes after the departure.
  request: (r: number, tripN: number, passenger: string, end = 24): string => `
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, expires_at)
select '${request(r)}', 'request', t.id, '${passenger}', t.driver_id, 'SRID=4326;POINT(35.6176 33.9708)',
  'Jounieh highway exit', t.departure_at - interval '15 minutes'
from public.trips as t where t.id = '${trip(tripN)}';
insert into private.route_quotes (id, trip_id, route_version, mode, subject_request_id, requested_by, inputs_hash, stops,
  route_line, distance_m, duration_s, detour_m, detour_s, campus_eta_at, provider, expires_at)
select '${quote(r)}', t.id, t.route_version, 'insert', '${request(r)}', t.driver_id, repeat('7', 64),
  jsonb_build_array(
    jsonb_build_object('seq', 0, 'kind', 'origin', 'stop_id', o.id, 'point',
      jsonb_build_array(extensions.st_x(o.point::extensions.geometry), extensions.st_y(o.point::extensions.geometry)),
      'label', o.label, 'eta_at', t.departure_at),
    jsonb_build_object('seq', 1, 'kind', case when t.direction = 'to_campus' then 'pickup' else 'dropoff' end,
      'point', '[35.6176, 33.9708]'::jsonb, 'label', 'Jounieh highway exit', 'eta_at', t.departure_at + interval '4 minutes',
      'leg_distance_m', 1500, 'leg_duration_s', 240),
    jsonb_build_object('seq', 2, 'kind', 'destination', 'stop_id', d.id, 'point',
      jsonb_build_array(extensions.st_x(d.point::extensions.geometry), extensions.st_y(d.point::extensions.geometry)),
      'label', d.label, 'eta_at', t.departure_at + interval '${String(end)} minutes', 'leg_distance_m', 16000,
      'leg_duration_s', ${String(end * 60 - 240)})),
  extensions.st_makeline(o.point::extensions.geometry, d.point::extensions.geometry)::extensions.geography,
  17500, ${String(end * 60)}, 900, 180, case when t.direction = 'to_campus' then t.departure_at + interval '${String(end)} minutes' end,
  'osrm', now() + interval '10 minutes'
from public.trips as t
join public.trip_stops as o on o.trip_id = t.id and o.kind = 'origin'
join public.trip_stops as d on d.trip_id = t.id and d.kind = 'destination'
where t.id = '${trip(tripN)}';`,
};

// Every row this suite wrote, removed as the owner so the database is as before (pgTAP's files expect, for example,
// no audit row they did not write). Foreign keys and triggers run for every delete but two: the members' consents
// and the accepts' audit rows are append-only by trigger, so only those two deletes run with session_replication_role
// set to replica (the owner alone can). The suite's audit rows must be the newest of the chain, so deleting them
// leaves the chain before them whole: checked first (else `pnpm db:reset`) and verified after. Both run under the
// chain's own lock (the transaction advisory lock private.audit_log_chain takes before it links a row), so no audit
// row written meanwhile can link to a row this deletes. No stop, booking or request may be left without its trip.
function cleanUp(): void {
  // A session a failed case left blocked on a lock outlives its docker client: end every race backend first, so
  // no held lock stops the deletes below (round 1).
  psql(`select pg_catalog.pg_terminate_backend(pid) from pg_catalog.pg_stat_activity
    where application_name like 'b33-race-%' and pid <> pg_catalog.pg_backend_pid();`);
  psql(`
begin;
do $c$ begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('private.audit_log'));
  if exists (select 1 from private.audit_log as a
             where a.id > (select min(s.id) from private.audit_log as s where s.actor_id::text like 'b33a0000-%')
               and coalesce(a.actor_id::text, '') not like 'b33a0000-%') then
    raise exception 'the race suite''s audit rows are not the newest of the chain: run pnpm db:reset';
  end if;
end $c$;
delete from realtime.messages where topic like 'trip:b33a0000-%' or topic like 'user:b33a0000-%';
delete from private.notification_outbox where recipient_id::text like 'b33a0000-%';
delete from public.notifications where user_id::text like 'b33a0000-%';
delete from private.idempotency_keys where user_id::text like 'b33a0000-%';
delete from private.rate_limit_counters where subject like 'b33a0000-%';
delete from private.route_quotes where requested_by::text like 'b33a0000-%';
delete from public.passenger_requests where passenger_id::text like 'b33a0000-%';
delete from public.reports where reporter_id::text like 'b33a0000-%' or target_user_id::text like 'b33a0000-%';
delete from public.ride_requests where passenger_id::text like 'b33a0000-%'
  or trip_id in (select t.id from public.trips as t where t.driver_id::text like 'b33a0000-%');
delete from public.bookings where passenger_id::text like 'b33a0000-%'
  or trip_id in (select t.id from public.trips as t where t.driver_id::text like 'b33a0000-%');
delete from public.trip_stops where trip_id in (select t.id from public.trips as t where t.driver_id::text like 'b33a0000-%');
delete from public.trips where driver_id::text like 'b33a0000-%';
delete from public.trip_series_exceptions where series_id in
  (select s.id from public.trip_series as s where s.driver_id::text like 'b33a0000-%');
delete from public.trip_series where driver_id::text like 'b33a0000-%';
set local session_replication_role = replica;
delete from public.consents where user_id::text like 'b33a0000-%';
delete from private.audit_log where actor_id::text like 'b33a0000-%';
set local session_replication_role = origin;
delete from public.attestations where user_id::text like 'b33a0000-%';
delete from public.profile_private where user_id::text like 'b33a0000-%';
delete from public.profiles where id::text like 'b33a0000-%';
delete from auth.users where id::text like 'b33a0000-%';
do $c$ begin
  if exists (select 1 from public.trip_stops as s where not exists (select 1 from public.trips as t where t.id = s.trip_id))
    or exists (select 1 from public.bookings as b where not exists (select 1 from public.trips as t where t.id = b.trip_id))
    or exists (select 1 from public.ride_requests as r where not exists (select 1 from public.trips as t where t.id = r.trip_id)) then
    raise exception 'the race suite left a stop, a booking or a request without its trip';
  end if;
  if exists (select 1 from private.verify_audit_chain()) then
    raise exception 'the audit chain is broken after the race suite''s clean-up';
  end if;
end $c$;
commit;`);
}

const owner = (sql: string): string => psql(sql).trim();

// The publish quote is made for this departure: publish_trip refuses a quote whose first stop leaves at another
// time (step 6b, the B28 quote-departure check, 20261215080000).
const departure =
  "(((now() at time zone 'Asia/Beirut')::date + 3 + time '18:40') at time zone 'Asia/Beirut')";
const publish = (car?: string): string => `select public.publish_trip(p_direction => 'to_campus',
  p_campus_id => (select id from public.campuses where code = 'CST'), p_pin_lat => 33.9817, p_pin_lng => 35.6267,
  p_departure_at => ${departure},
  p_latest_arrival_at => ((now() at time zone 'Asia/Beirut')::date + 3 + time '19:20') at time zone 'Asia/Beirut',
  p_seats => 3::smallint, p_route_quote_id => '${quote(100)}'${car === undefined ? '' : `, p_vehicle_id => '${car}'`})`;
const publishQuote = (driver: string): string => `
insert into private.route_quotes (id, mode, requested_by, inputs_hash, stops, route_line, distance_m, duration_s,
detour_m, detour_s, provider, base_distance_m, base_duration_s, expires_at)
select '${quote(100)}', 'publish', '${driver}', repeat('c', 64), jsonb_build_array(
  jsonb_build_object('seq', 0, 'kind', 'origin', 'point', '[35.6267, 33.9817]'::jsonb, 'label', 'Kaslik', 'eta_at', ${departure}),
  jsonb_build_object('seq', 1, 'kind', 'destination', 'point',
    jsonb_build_array(extensions.st_x(c.location::extensions.geometry), extensions.st_y(c.location::extensions.geometry)),
    'label', c.short_name, 'eta_at', ${departure} + interval '22 minutes')),
extensions.st_makeline(extensions.st_setsrid(extensions.st_makepoint(35.6267, 33.9817), 4326), c.location::extensions.geometry)::extensions.geography,
20300, 1320, 0, 0, 'osrm', 20300, 1320, now() + interval '10 minutes'
from public.campuses as c where c.code = 'CST';`;

withoutScheduledJobs();

describe('B33 races (03 §1.8, §5; T-RACE)', () => {
  const sessions: Session[] = [];
  const open = (name: string): Session => {
    const s = new Session(name);
    sessions.push(s);
    return s;
  };

  beforeAll(() => {
    cleanUp();
    psql(ownerSql.members());
  });
  // Every session a case opened is ended after it, so one hang never holds locks into the next case.
  afterEach(async () => {
    await Promise.all(sessions.splice(0).map((s) => s.close()));
  });
  afterAll(() => {
    cleanUp();
  });

  // 27 Dec: pg_cron's complete-deletions ran at 06:20:00 in the middle of a case here, which then waited on the audit chain.
  it("runs with the database's scheduled jobs paused, so none acts in the middle of a race", () => {
    expect(psql('select count(*) from cron.job where active;').trim()).toBe('0');
  });

  // Two calls on one request: the first holds the trip's lock (03 §1.8 level 3) until it commits; the second waits,
  // then finds the request no longer pending.
  async function race(
    first: { who: string; sql: string },
    second: { who: string; sql: string },
    tag: string,
    waits: RegExp = new RegExp('^Lock/(transactionid|tuple)$'),
  ): Promise<[Record<string, unknown>, Record<string, unknown>]> {
    const a = open(`${tag}-a`);
    const b = open(`${tag}-b`);
    await a.begin(first.who);
    const r1 = await a.call(first.sql);
    await b.begin(second.who);
    const pending = b.call(second.sql);
    // The second call must wait on the lock the first holds: the trip's row (03 §1.8 level 3), or the driver's
    // advisory lock (level 4) where a case says so.
    expect(await waitingOnLock(`${tag}-b`, pending)).toMatch(waits);
    await a.commit();
    const r2 = await pending;
    await b.commit();
    return [r1, r2];
  }

  it('an accept twice at once: one booking, the other invalid_state', async () => {
    psql(ownerSql.trip(1, member(1), 'to_campus', 3, '07:30') + ownerSql.request(1, 1, member(2)));
    const [r1, r2] = await race(
      { who: member(1), sql: accept(request(1), quote(1)) },
      { who: member(1), sql: accept(request(1), quote(1)) },
      's1',
    );
    expect([outcome(r1), outcome(r2)]).toEqual(['accepted', 'invalid_state']);
    expect(
      owner(`select count(*) from public.bookings where ride_request_id = '${request(1)}';`),
    ).toBe('1');
  });

  it('an accept, then the passenger withdraws: the withdrawal is invalid_state', async () => {
    psql(ownerSql.trip(2, member(1), 'to_campus', 3, '10:00') + ownerSql.request(2, 2, member(3)));
    const [r1, r2] = await race(
      { who: member(1), sql: accept(request(2), quote(2)) },
      { who: member(3), sql: `select public.withdraw_ride_request('${request(2)}')` },
      's2',
    );
    expect([outcome(r1), outcome(r2)]).toEqual(['accepted', 'invalid_state']);
    expect(owner(`select status from public.ride_requests where id = '${request(2)}';`)).toBe(
      'accepted',
    );
  });

  it('a withdrawal, then the driver accepts: the accept is invalid_state, no booking', async () => {
    psql(ownerSql.trip(3, member(1), 'to_campus', 3, '12:30') + ownerSql.request(3, 3, member(4)));
    const [r1, r2] = await race(
      { who: member(4), sql: `select public.withdraw_ride_request('${request(3)}')` },
      { who: member(1), sql: accept(request(3), quote(3)) },
      's3',
    );
    expect([outcome(r1), outcome(r2)]).toEqual(['withdrawn', 'invalid_state']);
    expect(
      owner(`select count(*) from public.bookings where ride_request_id = '${request(3)}';`),
    ).toBe('0');
  });

  it('a decline, then an accept on another device: the accept is invalid_state', async () => {
    psql(ownerSql.trip(4, member(1), 'to_campus', 3, '15:00') + ownerSql.request(4, 4, member(5)));
    const [r1, r2] = await race(
      { who: member(1), sql: `select public.decline_ride_request('${request(4)}')` },
      { who: member(1), sql: accept(request(4), quote(4)) },
      's4',
    );
    expect([outcome(r1), outcome(r2)]).toEqual(['declined', 'invalid_state']);
  });

  it('an accept, then a decline on another device: the decline is invalid_state', async () => {
    psql(ownerSql.trip(5, member(1), 'to_campus', 3, '17:30') + ownerSql.request(5, 5, member(6)));
    const [r1, r2] = await race(
      { who: member(1), sql: accept(request(5), quote(5)) },
      { who: member(1), sql: `select public.decline_ride_request('${request(5)}')` },
      's5',
    );
    expect([outcome(r1), outcome(r2)]).toEqual(['accepted', 'invalid_state']);
  });

  it('two accepts on the last seat: one booking, the other seat_unavailable', async () => {
    psql(
      ownerSql.trip(6, member(7), 'to_campus', 3, '07:30', 1) +
        ownerSql.request(6, 6, member(8)) +
        ownerSql.request(7, 6, member(9)),
    );
    const [r1, r2] = await race(
      { who: member(7), sql: accept(request(6), quote(6)) },
      { who: member(7), sql: accept(request(7), quote(7)) },
      's6',
    );
    expect([outcome(r1), outcome(r2)]).toEqual(['accepted', 'seat_unavailable']);
    expect(owner(`select seats_booked from public.trips where id = '${trip(6)}';`)).toBe('1');
  });

  // X (member 11) and Y (member 12), X < Y: X drives trip 7 with Y's request on it, Y drives trip 8 (the next day)
  // with X's. Both accepts lock the two members in ascending id, so both wait on X's lock, held here by a third
  // session; released, they run one after the other. Locked passenger first, they would deadlock (40P01).
  it('two members accepting each other crosswise never deadlock', async () => {
    const x = member(11);
    const y = member(12);
    psql(
      ownerSql.trip(7, x, 'to_campus', 3, '07:30') +
        ownerSql.request(8, 7, y) +
        ownerSql.trip(8, y, 'to_campus', 4, '07:30') +
        ownerSql.request(9, 8, x),
    );
    const gate = open('s7-gate');
    await gate.run(
      `set application_name = 'b33-race-s7-gate'; select pg_advisory_lock(private.lock_key('user', '${x}'));`,
    );
    const yAccepts = open('s7-y');
    const xAccepts = open('s7-x');
    await yAccepts.begin(y);
    const fromY = yAccepts.call(accept(request(9), quote(9)));
    expect(await waitingOnLock('s7-y', fromY)).toBe('Lock/advisory');
    await xAccepts.begin(x);
    const fromX = xAccepts.call(accept(request(8), quote(8)));
    expect(await waitingOnLock('s7-x', fromX)).toBe('Lock/advisory');
    await gate.run(`select pg_advisory_unlock(private.lock_key('user', '${x}'));`);
    // Whichever finishes first commits first, so the other can go on (a deadlock aborts one of them instead).
    const first = await Promise.race([fromY.then(() => 'y'), fromX.then(() => 'x')]);
    await (first === 'y' ? yAccepts : xAccepts).commit();
    const [ry, rx] = await Promise.all([fromY, fromX]);
    await (first === 'y' ? xAccepts : yAccepts).commit();
    expect([ry['state'], rx['state']]).not.toContain('40P01');
    expect([outcome(ry), outcome(rx)]).toEqual(['accepted', 'accepted']);
  });

  // Member 21 drives trip 9 from CST at 17:00 (window to 17:55) with member 22's request, whose quote ends at 18:30
  // (window to 19:00), and publishes a trip to CST at 18:40 (its checked range from 18:10): it meets the longer
  // window only. Both calls take the driver's lock (03 §1.8 level 4), so the second sees the first's trip.
  it('an accept that lengthens a from-campus window, then a publish that meets it: booking_conflict, never 23P01', async () => {
    psql(
      ownerSql.trip(9, member(21), 'from_campus', 3, '17:00') +
        ownerSql.request(10, 9, member(22), 90) +
        publishQuote(member(21)),
    );
    const [r1, r2] = await race(
      { who: member(21), sql: accept(request(10), quote(10)) },
      { who: member(21), sql: publish() },
      's8',
      new RegExp('^Lock/advisory$'),
    );
    expect(outcome(r1)).toBe('accepted');
    expect([outcome(r2), r2['state']]).toEqual(['booking_conflict', 'PT409']);
  });

  it('a publish, then an accept whose longer window meets it: the driver check refuses it, never 23P01', async () => {
    psql(
      ownerSql.trip(10, member(23), 'from_campus', 3, '17:00') +
        ownerSql.request(11, 10, member(24), 90) +
        publishQuote(member(23)).replaceAll(quote(100), quote(101)),
    );
    const [r1, r2] = await race(
      { who: member(23), sql: publish().replace(quote(100), quote(101)) },
      { who: member(23), sql: accept(request(11), quote(11)) },
      's9',
      new RegExp('^Lock/advisory$'),
    );
    expect(outcome(r1)).toBe('ok');
    expect([
      outcome(r2),
      r2['state'],
      (r2['detail'] as Record<string, unknown> | null)?.['field'],
    ]).toEqual(['booking_conflict', 'PT409', 'route_quote_id']);
  });

  // The minute tick (B31 part 1d) and an accept on one request. The tick is called as pg_cron calls it, as the
  // owner, with a p_now just past the request's expiry (the job takes the clock as an argument, 03 §1.5); the request
  // is the suite's earliest pending one, so the tick expires nothing else.
  // The tick expires every pending request due by its p_now, so the cases assume none but the suite's: checked first,
  // as the owner, with a clear error rather than a misleading count (the local stack is shared with phone work).
  const noForeignDue = (r: number): void => {
    psql(`do $c$ begin
  if exists (select 1 from public.ride_requests as o
             where o.status = 'pending' and o.id::text not like 'b33a0000-%'
               and o.expires_at <= (select r.expires_at + interval '1 second' from public.ride_requests as r
                                    where r.id = '${request(r)}')) then
    raise exception 'foreign pending requests on the local database: run pnpm db:reset';
  end if;
end $c$;`);
  };
  const tickAfter = (r: number): string =>
    `select private.job_trip_tick((select expires_at + interval '1 second' from public.ride_requests where id = '${request(r)}'))`;

  it('an accept holds the request, then the tick runs: the tick skips it without waiting, the accept wins', async () => {
    psql(
      ownerSql.trip(11, member(13), 'to_campus', 2, '07:30') + ownerSql.request(12, 11, member(14)),
    );
    const a = open('s10-accept');
    const tick = open('s10-tick');
    await a.begin(member(13));
    const r = await a.call(accept(request(12), quote(12)));
    noForeignDue(12);
    await tick.beginOwner();
    const ticked = tick.run(`${tickAfter(12)};`);
    expect(await waitingOnLock('s10-tick', ticked)).toBe('settled');
    expect(await ticked).toBe('0');
    // The tick also returns 0 when its expire step fails (it records the step and the SQLSTATE in its job_runs row
    // and goes on), so its own row, the one this transaction wrote, must show the step ran: no error, 0 rows.
    expect(
      await tick.run(`select coalesce(r.error, 'no error') || ', ' || r.rows from private.job_runs as r
        where r.job = 'trip-tick' and r.xmin = pg_catalog.pg_current_xact_id()::xid;`),
    ).toBe('no error, 0');
    expect(
      await tick.run(`select status from public.ride_requests where id = '${request(12)}';`),
    ).toBe('pending');
    await tick.run('rollback;');
    await a.commit();
    expect(outcome(r)).toBe('accepted');
    expect(owner(`select status from public.ride_requests where id = '${request(12)}';`)).toBe(
      'accepted',
    );
  });

  it('the tick expires the request, then an accept: the accept waits, then invalid_state naming expired', async () => {
    // The request runs out on its TTL (03 DL-11: least(departure - 15 min, sent + request.ttl)), an hour before its
    // 07:00 departure and before trip 11's 07:30: since B38 (20261216006000) the tick also locks and advances every
    // trip inside its boarding lead, so at the usual departure - 15 min it would lock this trip and advance trip 11,
    // and neither the wait below nor the tick's count would be the request's alone.
    psql(
      ownerSql.trip(12, member(15), 'to_campus', 2, '07:00') +
        ownerSql.request(13, 12, member(16)) +
        `update public.ride_requests set expires_at = expires_at - interval '45 minutes' where id = '${request(13)}';`,
    );
    const tick = open('s11-tick');
    const a = open('s11-accept');
    noForeignDue(13);
    await tick.beginOwner();
    expect(await tick.run(`${tickAfter(13)};`)).toBe('1');
    expect(
      await tick.run(`select status from public.ride_requests where id = '${request(13)}';`),
    ).toBe('expired');
    await a.begin(member(15));
    const pending = a.call(accept(request(13), quote(13)));
    expect(await waitingOnLock('s11-accept', pending)).toMatch(
      new RegExp('^Lock/(transactionid|tuple)$'),
    );
    await tick.run('commit;');
    const r = await pending;
    await a.commit();
    // The accept's own check answers, not the status trigger behind it: {state, allowed}, no table.
    expect([outcome(r), r['detail']]).toEqual([
      'invalid_state',
      { state: 'expired', allowed: ['pending'] },
    ]);
    expect(
      owner(
        `select status || ' ' || coalesce(closed_reason, '-') from public.ride_requests where id = '${request(13)}';`,
      ),
    ).toBe('expired expiry');
    expect(
      owner(`select count(*) from public.bookings where ride_request_id = '${request(13)}';`),
    ).toBe('0');
  });

  // T-RACE-1 (RC-1; 08 PT-BIZ-01; 09 §4.4): member 30 drives trip 16 with one seat and twenty pending requests, from
  // members 31 to 50, and accepts all twenty at once from twenty sessions. A gate session holds the trip's row, so
  // every accept is queued on it (03 §1.8 level 3) before any can run; released, they take it one by one, each
  // committing as soon as it has answered. The first takes the seat; the other nineteen find the trip full and keep
  // their requests pending (03 §3.4).
  it('twenty accepts at once on the last seat: exactly one booking, nineteen seat_unavailable', async () => {
    const driver = member(30);
    const racers = Array.from({ length: 20 }, (_, i) => ({
      n: 21 + i,
      name: `s12-${String(i + 1)}`,
    }));
    psql(
      ownerSql.trip(16, driver, 'to_campus', 3, '19:00', 1) +
        racers.map(({ n }) => ownerSql.request(n, 16, member(10 + n))).join(''),
    );
    const gate = open('s12-gate');
    await gate.beginOwner();
    expect(await gate.run(`select 1 from public.trips where id = '${trip(16)}' for update;`)).toBe(
      '1',
    );
    const opened = racers.map((r) => ({ ...r, s: open(r.name) }));
    await Promise.all(opened.map(({ s }) => s.begin(driver)));
    const started = opened.map(({ n, name, s }) => ({
      name,
      call: s.call(accept(request(n), quote(n))).then(async (r) => {
        await s.commit();
        return r;
      }),
    }));
    for (const { name, call } of started) {
      expect(await waitingOnLock(name, call)).toMatch(new RegExp('^Lock/(transactionid|tuple)$'));
    }
    await gate.run('commit;');
    const results = await Promise.all(started.map(({ call }) => call));
    const tally: Record<string, number> = {};
    for (const r of results) tally[outcome(r)] = (tally[outcome(r)] ?? 0) + 1;
    expect(tally).toEqual({ accepted: 1, seat_unavailable: 19 });
    expect(
      owner(
        `select count(*) from public.bookings where trip_id = '${trip(16)}' and status in ('confirmed', 'boarded');`,
      ),
    ).toBe('1');
    expect(owner(`select seats_booked from public.trips where id = '${trip(16)}';`)).toBe('1');
    expect(
      owner(
        `select count(*) from public.ride_requests where trip_id = '${trip(16)}' and status = 'pending';`,
      ),
    ).toBe('19');
  });

  // T-RACE-2 (RC-2, 03 §1.4): a double tap on Accept, the same p_client_request_id from two sessions. The second
  // waits on the first's uncommitted key row (idem_begin's insert), then returns the response the first stored.
  // (RC-2's "one hold" is the wallet's, X6: no hold exists before it.)
  it('the same client_request_id twice at once: one booking, identical answers', async () => {
    const key = id(4001);
    psql(
      ownerSql.trip(13, member(17), 'to_campus', 3, '09:00') + ownerSql.request(14, 13, member(18)),
    );
    const [r1, r2] = await race(
      { who: member(17), sql: accept(request(14), quote(14), key) },
      { who: member(17), sql: accept(request(14), quote(14), key) },
      's13',
    );
    expect(outcome(r1)).toBe('accepted');
    expect(r2).toEqual(r1);
    const booking = owner(
      `select string_agg(id::text, ',') from public.bookings where ride_request_id = '${request(14)}';`,
    );
    expect((r1['ok'] as Record<string, unknown>)['booking_id']).toBe(booking);
    expect(
      owner(
        `select count(*) from private.idempotency_keys where user_id = '${member(17)}' and key = '${key}'
           and rpc = 'accept_ride_request' and response ->> 'booking_id' = '${booking}';`,
      ),
    ).toBe('1');
  });

  // T-RACE-3 (RC-3, RQ-4): member 25 has a pending request on trip 14 (member 26 drives, 07:00) and one on trip 15
  // (member 27 drives, 07:45), the same direction on the same Beirut day. Both drivers accept at once: the second
  // waits on the passenger's lock (03 §1.8 level 4, before the request's row), then finds its request withdrawn by
  // the first accept's withdraw_siblings and answers invalid_state.
  it('two drivers accept two sibling requests of one passenger at once: one booking, the other withdrawn', async () => {
    psql(
      ownerSql.trip(14, member(26), 'to_campus', 3, '07:00') +
        ownerSql.request(15, 14, member(25)) +
        ownerSql.trip(15, member(27), 'to_campus', 3, '07:45') +
        ownerSql.request(16, 15, member(25)),
    );
    const [r1, r2] = await race(
      { who: member(26), sql: accept(request(15), quote(15)) },
      { who: member(27), sql: accept(request(16), quote(16)) },
      's14',
      new RegExp('^Lock/advisory$'),
    );
    expect(outcome(r1)).toBe('accepted');
    expect([outcome(r2), r2['state'], r2['detail']]).toEqual([
      'invalid_state',
      'PT409',
      { state: 'withdrawn', allowed: ['pending'] },
    ]);
    expect(
      owner(
        `select status || ' ' || coalesce(closed_reason, '-') from public.ride_requests where id = '${request(16)}';`,
      ),
    ).toBe('withdrawn sibling_accepted');
    expect(
      owner(
        `select string_agg(ride_request_id::text, ',') from public.bookings where passenger_id = '${member(25)}';`,
      ),
    ).toBe(request(15));
  });

  // B47: a ban that commits while the member's own call waits. The call passed its account check before the
  // ban, so only a check made after the wait can refuse it.
  async function banThen(
    uid: string,
    tag: string,
    sql: string,
    waits: RegExp = new RegExp('^Lock/advisory$'),
  ): Promise<Record<string, unknown>> {
    const ban = open(`${tag}-a`);
    const b = open(`${tag}-b`);
    await ban.beginOwner();
    await ban.run(`select private.suspend_effects('${uid}', 'infinity', now());`);
    await b.begin(uid);
    const pending = b.call(sql);
    expect(await waitingOnLock(`${tag}-b`, pending)).toMatch(waits);
    await ban.commit();
    const r = await pending;
    await b.commit();
    return r;
  }

  it('a ride request sent while the ban commits: account_inactive, no request', async () => {
    psql(ownerSql.trip(20, member(51), 'to_campus', 4, '07:30'));
    const r = await banThen(
      member(52),
      's20',
      `select public.create_ride_request('${trip(20)}', 33.9708, 35.6176, 'Jounieh highway exit')`,
    );
    expect(outcome(r)).toBe('account_inactive');
    expect(
      owner(`select count(*) from public.ride_requests where passenger_id = '${member(52)}';`),
    ).toBe('0');
  });

  it('a pin posted while the ban commits: account_inactive, no pin', async () => {
    const r = await banThen(
      member(53),
      's21',
      `select public.create_passenger_request('to_campus', (select id from public.campuses where code = 'CST'),
        33.9708, 35.6176, 'Jounieh highway exit', (now() at time zone 'Asia/Beirut')::date + 4, '08:00')`,
    );
    expect(outcome(r)).toBe('account_inactive');
    expect(
      owner(`select count(*) from public.passenger_requests where passenger_id = '${member(53)}';`),
    ).toBe('0');
  });

  it('a trip published while the ban commits: account_inactive, no trip', async () => {
    psql(publishQuote(member(54)).replaceAll(quote(100), quote(102)));
    const r = await banThen(member(54), 's22', publish().replace(quote(100), quote(102)));
    expect(outcome(r)).toBe('account_inactive');
    expect(owner(`select count(*) from public.trips where driver_id = '${member(54)}';`)).toBe('0');
  });

  // B40: a suspension takes every user lock it needs in ascending id (03 §1.8 level 4), as a cancel does. P drives a
  // trip carrying Q and holds a seat, after the suspension ends, on another driver's trip that carries Q too. Q's id
  // is the lower one: a suspension that locked P first would hold P and want Q while the cancel holds Q and wants P.
  it('a suspension and a driver cancel over the same two passengers never deadlock', async () => {
    const [driver, q, p] = [member(40), member(41), member(42)];
    // Three seats written as the owner: the race is about lock order, not about how a seat was taken.
    const seat = (tripN: number, passenger: string): string => `
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, '${passenger}', t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at, t.window_end_at, now(),
  t.edit_seq from public.trips as t where t.id = '${trip(tripN)}';`;
    psql(
      ownerSql.trip(90, driver, 'to_campus', 30, '07:30') +
        ownerSql.trip(91, p, 'to_campus', 2, '07:30') +
        seat(90, q) +
        seat(90, p) +
        seat(91, q) +
        `update public.trips set seats_booked = 2 where id = '${trip(90)}';
update public.trips set seats_booked = 1 where id = '${trip(91)}';`,
    );
    const gate = open('s40-gate');
    await gate.beginOwner();
    await gate.run(`select pg_catalog.pg_advisory_xact_lock(private.lock_key('user', '${p}'));`);
    const suspension = open('s40-suspend');
    await suspension.beginOwner();
    const suspended = suspension.run(
      `select private.suspend_effects('${p}', now() + interval '7 days', now());`,
    );
    expect(await waitingOnLock('s40-suspend', suspended)).toBe('Lock/advisory');
    const cancel = open('s40-cancel');
    await cancel.beginOwner();
    const cancelled = cancel.run(
      `select private.cancel_trip_core('${trip(90)}', '${driver}', 'other', 'Race test', true, now());`,
    );
    // Both are settled below; a deadlock victim must not surface as an unhandled rejection meanwhile.
    cancelled.catch(() => undefined);
    expect(await waitingOnLock('s40-cancel', cancelled)).toBe('Lock/advisory');
    await gate.commit();
    await suspended;
    await suspension.commit();
    await cancelled;
    await cancel.commit();
    expect(
      owner(`select count(*) from public.trips where id in ('${trip(90)}', '${trip(91)}')
        and status = 'cancelled';`),
    ).toBe('2');
  });

  // The same order against an accept: Q accepts P's request (Q's and P's locks, ascending) while P is suspended and
  // drives a trip carrying Q. A suspension that locked P first would hold P and want Q while the accept holds Q.
  it('a suspension and an accept over the same two members never deadlock', async () => {
    // Both stay clear of members 31 to 50, any of whom may already hold a seat that day from the twenty accepts.
    const [q, p] = [member(28), member(29)];
    psql(
      ownerSql.trip(94, q, 'to_campus', 3, '07:30') +
        ownerSql.request(94, 94, p) +
        ownerSql.trip(95, p, 'to_campus', 4, '07:30') +
        `insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
  window_end_at, confirmed_at, edit_seq_seen)
select t.id, '${q}', t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at, t.window_end_at, now(),
  t.edit_seq from public.trips as t where t.id = '${trip(95)}';
update public.trips set seats_booked = 1 where id = '${trip(95)}';`,
    );
    const gate = open('s43-gate');
    await gate.beginOwner();
    await gate.run(`select pg_catalog.pg_advisory_xact_lock(private.lock_key('user', '${q}'));`);
    const accepts = open('s43-accept');
    await accepts.begin(q);
    const accepted = accepts.call(accept(request(94), quote(94)));
    expect(await waitingOnLock('s43-accept', accepted)).toBe('Lock/advisory');
    const suspension = open('s43-suspend');
    await suspension.beginOwner();
    const suspended = suspension.run(
      `select private.suspend_effects('${p}', now() + interval '7 days', now());`,
    );
    // Both are settled below; a deadlock victim must not surface as an unhandled rejection meanwhile.
    suspended.catch(() => undefined);
    expect(await waitingOnLock('s43-suspend', suspended)).toBe('Lock/advisory');
    const settled = suspended.then(
      () => 'done',
      (e: unknown) => String(e),
    );
    await gate.commit();
    const answer = await accepted;
    await accepts.commit();
    // The accept gave the suspended member a seat while the suspension waited: it stops whole, never as a deadlock
    // victim, and the next try ends that seat too.
    expect(await settled).toMatch(/invalid_state/);
    expect(outcome(answer)).toBe('accepted');
    owner(`select private.suspend_effects('${p}', now() + interval '7 days', now());`);
    expect(owner(`select status from public.bookings where trip_id = '${trip(94)}';`)).toBe(
      'cancelled_by_system',
    );
  });

  it('suspension against a cancel of a series trip: the series lock does not deadlock the foreign key check', async () => {
    const driver = member(33);
    const series = id(9000);
    owner(`${ownerSql.trip(92, driver, 'to_campus', 6, '08:00')}
      insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
        local_departure_time, local_latest_arrival_time, seats_total, starts_on)
      select '${series}', t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label,
        array[extract(isodow from t.occurrence_date)]::smallint[], '08:00', '08:25', 3, t.occurrence_date
      from public.trips as t where t.id = '${trip(92)}';
      update public.trips set series_id = '${series}', seats_booked = 1 where id = '${trip(92)}';
      insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
        window_end_at, confirmed_at, edit_seq_seen)
      select t.id, '${member(34)}', t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at, t.window_end_at,
        now(), t.edit_seq from public.trips as t where t.id = '${trip(92)}';`);
    const cancel = open('s40-series-cancel');
    await cancel.beginOwner();
    await cancel.run(`select 1 from public.trips where id = '${trip(92)}' for update;`);
    const suspension = open('s40-series-suspend');
    await suspension.beginOwner();
    const suspended = suspension.run(
      `select private.suspend_effects('${driver}', now() + interval '30 days', now());`,
    );
    suspended.catch(() => undefined);
    expect(await waitingOnLock('s40-series-suspend', suspended)).toBe('Lock/transactionid');
    await cancel.run(
      `select private.cancel_trip_core('${trip(92)}', '${driver}', 'other', 'Race test', true, now());`,
    );
    await cancel.commit();
    await suspended;
    await suspension.commit();
    expect(owner(`select status from public.trips where id = '${trip(92)}';`)).toBe('cancelled');
  });

  // A seat accepted while a suspension waits for the member's lock is on a trip it did not lock: it stops whole.
  it('a suspension stops when a seat appeared while it waited for a lock', async () => {
    const [d, p] = [member(31), member(32)];
    psql(ownerSql.trip(96, d, 'to_campus', 5, '07:30') + ownerSql.request(96, 96, p));
    const accepts = open('s44-accept');
    await accepts.begin(d);
    const answer = await accepts.call(accept(request(96), quote(96)));
    expect(outcome(answer)).toBe('accepted');
    const suspension = open('s44-suspend');
    await suspension.beginOwner();
    const suspended = suspension.run(
      `select private.suspend_effects('${p}', now() + interval '7 days', now());`,
    );
    const refused = expect(suspended).rejects.toThrow(/invalid_state/);
    expect(await waitingOnLock('s44-suspend', suspended)).toBe('Lock/advisory');
    await accepts.commit();
    await refused;
    expect(owner(`select status from public.bookings where trip_id = '${trip(96)}';`)).toBe(
      'confirmed',
    );
  });

  // Issue #785 (03 §1.8): a run over two series holds the first while it waits for the second driver's lock, which
  // a cancel of the first driver's weekly trip holds for its passenger; the cancel then needs KEY SHARE on the
  // first series (its second update of the trip re-checks the foreign key). FOR UPDATE on the series refuses that.
  // Members 19 and 20 are this case's own: one of 31 to 50 wins the twenty-accepts seat above, on the same day.
  it('a run over two series and a cancel of a weekly trip never deadlock', async () => {
    const series = (n: number, driver: string): string => `
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on)
select '${id(4000 + n)}', '${driver}', c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik',
  '{1,2,3,4,5,6,7}', '19:30', '20:10', 3, (now() at time zone 'Asia/Beirut')::date
from public.campuses as c where c.code = 'CST';`;
    psql(
      ownerSql.trip(60, member(19), 'to_campus', 3, '19:30') +
        ownerSql.request(60, 60, member(20)) +
        series(1, member(19)) +
        series(2, member(20)) +
        `update public.trips set series_id = '${id(4001)}' where id = '${trip(60)}';`,
    );
    const seat = open('r-accept');
    await seat.begin(member(19));
    expect(outcome(await seat.call(accept(request(60), quote(60))))).toBe('accepted');
    await seat.commit();

    // The booking's row is held so that the cancel stops after its passenger's lock.
    const hold = open('r-hold');
    await hold.beginOwner();
    await hold.run(`select 1 from public.bookings where trip_id = '${trip(60)}' for update;`);
    const cancel = open('r-cancel');
    await cancel.begin(member(19));
    const cancelled = cancel.call(`select public.cancel_trip('${trip(60)}')`);
    expect(await waitingOnLock('r-cancel', cancelled)).toBe('Lock/transactionid');

    const run = open('r-run');
    await run.beginOwner();
    const made = run.run(`select private.materialise_series('${id(4001)}', now());
select private.materialise_series('${id(4002)}', now());`);
    // The run commits as soon as it is done, so the cancel is never left waiting on it.
    const runDone = made.then(
      async () => {
        await run.commit();
        return 'made';
      },
      (error: unknown) => String(error),
    );
    expect(await waitingOnLock('r-run', made)).toBe('Lock/advisory');

    await hold.commit();
    const answer = await cancelled;
    await cancel.commit();
    expect([outcome(answer), await runDone]).toEqual(['ok', 'made']);
  });

  // B43 (03 §1.8; found by the group-chat review, 27 Dec 2026): a completed deletion used to take the audit chain's one lock
  // (account.deleted) before the row locks its own deletes need, while another call holds such a row and then wants the
  // audit chain. The deletion now takes the audit chain last, so it cannot be one half of that cycle. Each case holds the
  // row the deletion needs, starts the deletion (which waits for it), then audits as the other call does.
  const deletionCycle = async (
    tag: string,
    n: number,
    [driver, gone, other]: [string, string, string],
    setUp: string,
    hold: string,
    afterAudit = '',
  ): Promise<{ wait: string; deleted: string; held: string }> => {
    psql(
      ownerSql.trip(n, driver, 'to_campus', n - 67, '07:30') +
        `insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, p.id, t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at, t.window_end_at, now(), t.edit_seq
from public.trips as t, unnest(array['${gone}'::uuid, '${other}'::uuid]) as p (id) where t.id = '${trip(n)}';
update public.trips set seats_booked = 2 where id = '${trip(n)}';
select private.end_booking(b.id, 'cancelled_by_passenger', 'member_choice', null, false, now())
from public.bookings as b where b.trip_id = '${trip(n)}' and b.passenger_id = '${gone}';
update public.profile_private set deletion_requested_at = now() - interval '8 days' where user_id = '${gone}';` +
        setUp,
    );
    const holder = open(`${tag}-hold`);
    await holder.beginOwner();
    await holder.run(hold);
    const deletion = open(`${tag}-delete`);
    await deletion.beginOwner();
    const deleted = deletion.run(`select svc.delete_account('${gone}', now());`);
    deleted.catch(() => undefined);
    const wait = await waitingOnLock(`${tag}-delete`, deleted);
    // The other call goes on as block_user and the admin calls do: its audit row, after the row it holds.
    const held = holder.run(
      `select private.audit('${driver}', 'account.deleted', 'user', '${other}', '{"trips_cancelled": 0}'::jsonb);${afterAudit}`,
    );
    held.catch(() => undefined);
    const settle = (p: Promise<string>): Promise<string> =>
      p.then(
        () => 'ok',
        (error: unknown) => (error instanceof Error ? error.message : String(error)),
      );
    const answers = { wait, held: await settle(held), deleted: '' };
    await holder.run('commit;').catch(() => undefined);
    answers.deleted = await settle(deleted);
    await deletion.run('rollback;').catch(() => undefined);
    return answers;
  };

  it("a completed deletion and a block on a trip that holds the deleted member's cancelled seat never deadlock", async () => {
    // block_user's first step: the trip (level 3) of a shared booking, then its audit row.
    const { wait, held, deleted } = await deletionCycle(
      'd43-trip',
      70,
      [member(45), member(44), member(46)],
      '',
      `select 1 from public.trips where id = '${trip(70)}' for update;`,
    );
    expect(wait).toMatch(/^Lock\/(transactionid|tuple)$/);
    expect([held, deleted]).toEqual(['ok', 'ok']);
  });

  // The reports ABOUT the member: a staff call on one (admin_remove_message) holds it, audits, then tells the reported member (a key share on their row).
  const settleText = (p: Promise<string>): Promise<string> =>
    p.then(
      () => 'ok',
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );
  const auditRow = (actor: string, entity: string): string =>
    `select private.audit('${actor}', 'account.deleted', 'user', '${entity}', '{"trips_cancelled": 0}'::jsonb);`;

  it("a staff call that holds a report, audits and tells the reported member, against that member's deletion", async () => {
    const [target, reporter] = [member(39), member(43)];
    psql(`insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence)
        values ('${request(72)}', '${reporter}', 'member', '${target}', 'other', 'profile', '{"schema": 1}');
      update public.reports set status = 'dismissed', closed_at = now() where id = '${request(72)}';
      update public.profile_private set deletion_requested_at = now() - interval '11 days' where user_id = '${target}';`);
    const holder = open('p2-hold');
    await holder.beginOwner();
    await holder.run(`select 1 from public.reports where id = '${request(72)}' for update;`);
    const deletion = open('p2-delete');
    await deletion.beginOwner();
    const deleted = deletion.run(`select svc.delete_account('${target}', now());`);
    deleted.catch(() => undefined);
    await waitingOnLock('p2-delete', deleted);
    const held = holder.run(
      `${auditRow(reporter, target)}\nselect private.emit('report.closed', '${target}', jsonb_build_object('report_id', '${request(72)}'), 'race:' || gen_random_uuid()::text, null, null);`,
    );
    held.catch(() => undefined);
    const answers = [await settleText(held)];
    await holder.run('rollback;').catch(() => undefined);
    answers.push(await settleText(deleted));
    await deletion.run('rollback;').catch(() => undefined);
    expect(answers).toEqual(['ok', 'ok']);
  });

  // accept_legal_document (the real call): the member's private row first (and no user lock), then the consent row, the audit row and
  // complete_onboarding. A sanction on the member (admin_apply_sanction) locks that row first, then takes the member's user lock
  // (suspend_effects), then audits: the acceptance must not take the user lock or the audit row before the row.

  it("an acceptance of the charter and a staff call that holds the member's private row and then audits never deadlock", async () => {
    const [who, staff] = [member(55), member(43)];
    const sanction = open('p3-sanction');
    await sanction.beginOwner();
    await sanction.run(`select 1 from public.profile_private where user_id = '${who}' for update;`);
    const accept = open('p3-accept');
    await accept.beginOwner();
    // A published charter, inside this transaction only (rolled back with it), so the call has a current version to accept.
    await accept.run(`insert into public.legal_documents (kind, version, title, body_md, published_at)
      values ('charter', 'charter@v90', 'Community charter', 'The race suite charter.', now() - interval '1 minute');
      select set_config('request.jwt.claims', json_build_object('sub', '${who}', 'role', 'authenticated')::text, true);
      set local role authenticated;`);
    const accepted = accept.run(`select public.accept_legal_document('charter', 'charter@v90');`);
    accepted.catch(() => undefined);
    await waitingOnLock('p3-accept', accepted);
    // admin_apply_sanction: the member's private row (held above), then suspend_effects' user lock, then the audit row.
    const held = sanction.run(
      `select pg_catalog.pg_advisory_xact_lock(private.lock_key('user', '${who}'));\n${auditRow(staff, who)}`,
    );
    held.catch(() => undefined);
    const answers = [await settleText(held)];
    await sanction.run('rollback;').catch(() => undefined);
    answers.push(await settleText(accepted));
    await accept.run('rollback;').catch(() => undefined);
    expect(answers).toEqual(['ok', 'ok']);
  });

  it("the deletion job with two members ready and a block on the second one's trip skips the second, never deadlocks", async () => {
    const [first, second, driver, other] = [member(35), member(36), member(37), member(38)];
    psql(
      ownerSql.trip(72, driver, 'to_campus', 5, '07:30') +
        `insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, p.id, t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at, t.window_end_at, now(), t.edit_seq
from public.trips as t, unnest(array['${second}'::uuid, '${other}'::uuid]) as p (id) where t.id = '${trip(72)}';
update public.trips set seats_booked = 2 where id = '${trip(72)}';
select private.end_booking(b.id, 'cancelled_by_passenger', 'member_choice', null, false, now())
from public.bookings as b where b.trip_id = '${trip(72)}' and b.passenger_id = '${second}';
-- Only these two are ready: earlier cases left requests on other members of the suite.
update public.profile_private set deletion_requested_at = null where user_id::text like 'b33a0000-%';
update public.profile_private set deletion_requested_at = now() - interval '9 days' where user_id = '${first}';
update public.profile_private set deletion_requested_at = now() - interval '8 days' where user_id = '${second}';`,
    );
    const holder = open('d43-job-hold');
    await holder.beginOwner();
    await holder.run(`select 1 from public.trips where id = '${trip(72)}' for update;`);
    const job = open('d43-job');
    await job.beginOwner();
    const done = job.run('select private.job_complete_deletions(now());');
    done.catch(() => undefined);
    // The job now waits only 300 ms for the trip, so a slow probe may find it already settled (not committed: it still holds the chain).
    expect(await waitingOnLock('d43-job', done)).toMatch(/^(Lock\/(transactionid|tuple)|settled)$/);
    const held = holder.run(
      `select private.audit('${driver}', 'account.deleted', 'user', '${other}', '{"trips_cancelled": 0}'::jsonb);`,
    );
    held.catch(() => undefined);
    const settle = (p: Promise<string>): Promise<string> =>
      p.then(
        (text) => `ok:${text}`,
        (error: unknown) => (error instanceof Error ? error.message : String(error)),
      );
    // The job's answer first: it holds the audit chain from the first member on, so its wait for the second member's trip (held by a
    // call that wants the chain) is cut short: one member done, the other skipped for ten minutes; never a deadlock.
    const doneAnswer = await settle(done);
    // Read inside the job's transaction, which is then rolled back: the suite's clean-up expects no deletion row after its own audit rows.
    const state = await settle(
      job.run(`select (select count(*) from public.profiles where id = '${second}')::text || ' / ' ||
        coalesce((select r.error from private.job_runs as r where r.job = 'complete-deletions' order by r.id desc limit 1), 'none');`),
    );
    await job.run('rollback;').catch(() => undefined);
    const heldAnswer = await settle(held);
    await holder.run('rollback;').catch(() => undefined);
    expect(heldAnswer).toMatch(/^ok:/);
    expect(doneAnswer).toBe('ok:1');
    // The second member is still there and the run records no failure (a deadlock victim is recorded as deletions_failed: 1 (40P01)).
    expect(state).toBe('ok:1 / none');
    // The next run, with the holder gone, completes both (rolled back as well).
    expect(psql(`begin;\nselect private.job_complete_deletions(now());\nrollback;`).trim()).toBe(
      '2',
    );
  });

  it('a completed deletion and a staff call on a report the deleted member filed never deadlock', async () => {
    // admin_dismiss_report and its kin: the report's row (the reporter's key is set null by the deletion), then the audit row.
    const { wait, held, deleted } = await deletionCycle(
      'd43-report',
      71,
      [member(49), member(47), member(48)],
      `insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence)
        values ('${request(70)}', '${member(47)}', 'member', '${member(48)}', 'other', 'profile', '{"schema": 1}');`,
      `select 1 from public.reports where id = '${request(70)}' for update;`,
      // ... and then tells the reporter, which needs a key share on the reporter's row.
      `\nselect private.emit('report.closed', '${member(47)}', jsonb_build_object('report_id', '${request(70)}'), 'race:' || gen_random_uuid()::text, null, null);`,
    );
    expect(wait).toMatch(/^Lock\/(transactionid|tuple)$/);
    expect([held, deleted]).toEqual(['ok', 'ok']);
  });
});

// B57 (extra X1, review-log X1-7): two saves at once never pass the three-car cap: the second waits on the member's
// lock. The flag, the model and the cars are removed again.
describe('B57: car saves of one member are serialised (03 §1.8 level 4)', () => {
  const owner = member(50);
  const clean = (): void => {
    psql(`delete from public.vehicles where owner_id = '${owner}';
delete from public.vehicle_models where slug = 'b57-race';
delete from private.idempotency_keys where user_id = '${owner}';
delete from private.rate_limit_counters where subject like '${owner}%';
update public.app_settings set value = 'false' where key = 'features.vehicles';`);
  };
  afterAll(() => {
    clean();
    cleanUp();
  });

  const car = id(4001);
  const oneCar = (): void => {
    cleanUp();
    psql(ownerSql.members());
    clean();
    psql(`update public.app_settings set value = 'true' where key = 'features.vehicles';
insert into public.vehicle_models (slug, make, model, model_year_from, model_year_to, powertrain, fuel_grade, category,
  consumption_source, source_cycle, l_per_100km, dataset_version, licence_note)
values ('b57-race', 'Fixture', 'Race', 2000, 2030, 'ice', 'ron95', 'compact', 'epa', 'epa_label', 6, 'fixture',
  'Fictitious test row.');
insert into public.vehicles (id, owner_id, vehicle_model_id, model_year, colour, plate, seats_max, is_default)
select '${car}', '${owner}', m.id, 2020, 'grey', 'X1', 4, true from public.vehicle_models as m where m.slug = 'b57-race';
${publishQuote(owner)}`);
  };
  async function inTurn(first: string, second: string): Promise<string[]> {
    const a = new Session('car-a');
    const b = new Session('car-b');
    try {
      await a.begin(owner);
      const r1 = await a.call(first);
      await b.begin(owner);
      const pending = b.call(second);
      expect(await waitingOnLock('car-b', pending)).toBe('Lock/advisory');
      await a.commit();
      const r2 = await pending;
      await b.commit();
      return [outcome(r1), outcome(r2)];
    } finally {
      await a.close();
      await b.close();
    }
  }

  it('a car deleted while a ride is being published with it: the delete waits, then vehicle_in_use', async () => {
    oneCar();
    expect(await inTurn(publish(car), `select public.delete_vehicle('${car}')`)).toEqual([
      'ok',
      'vehicle_in_use',
    ]);
  });

  it('a ride published while its car is being deleted: the publish waits, then refuses the car', async () => {
    oneCar();
    expect(await inTurn(`select public.delete_vehicle('${car}')`, publish(car))).toEqual([
      'ok',
      'invalid_input',
    ]);
    expect(psql(`select count(*) from public.trips where driver_id = '${owner}';`).trim()).toBe(
      '0',
    );
  });

  it('a fourth car cannot slip in beside a third', async () => {
    cleanUp();
    psql(ownerSql.members());
    clean();
    psql(`update public.app_settings set value = 'true' where key = 'features.vehicles';
insert into public.vehicle_models (slug, make, model, model_year_from, model_year_to, powertrain, fuel_grade, category,
  consumption_source, source_cycle, l_per_100km, dataset_version, licence_note)
values ('b57-race', 'Fixture', 'Race', 2000, 2030, 'ice', 'ron95', 'compact', 'epa', 'epa_label', 6, 'fixture',
  'Fictitious test row.');
insert into public.vehicles (owner_id, vehicle_model_id, model_year, colour, plate, seats_max, is_default)
select '${owner}', m.id, 2020, 'grey', 'X' || n, 4, n = 1
from public.vehicle_models as m, generate_series(1, 2) as n where m.slug = 'b57-race';`);
    const save = (plate: string): string =>
      `select public.upsert_vehicle(null, (select id from public.vehicle_models where slug = 'b57-race'), null, 2020,
        'grey', '${plate}', false, null)`;
    const first = new Session('cars-a');
    const second = new Session('cars-b');
    try {
      await first.begin(owner);
      await second.begin(owner);
      expect(await first.call(save('X3'))).toHaveProperty('ok');
      const pending = second.call(save('X4'));
      expect(await waitingOnLock('cars-b', pending)).toBe('Lock/advisory');
      await first.commit();
      expect(outcome(await pending)).toBe('limit_reached');
      await second.commit();
      expect(
        psql(
          `select count(*) from public.vehicles where owner_id = '${owner}' and archived_at is null;`,
        ).trim(),
      ).toBe('3');
    } finally {
      await first.close();
      await second.close();
    }
  }, 60_000);
});
