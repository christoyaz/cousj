// B43 part 5b (design 03 §1.8, §8.8 T-RACE): a seat accepted while a deletion waits for the member's user lock never deadlocks with
// the driver's cancel. The member P's deletion (private.deletion_effects) waits for P's lock, which an accept holds; the accept
// then commits a seat of P on the driver Q's trip T (a trip the deletion had not locked); the driver's cancel of T holds T and
// wants P's lock. Before the fix the deletion went on, ended the seat and wanted T: a deadlock. Now it finds the seat on a trip
// it did not lock and stops with invalid_state (seat_appeared), rolled back whole, for its caller to try again.
// Whether the deadlock itself happens depends on which waiter wakes first, so the case asserts the property that prevents it: the
// deletion never ends a seat on a trip it did not lock (it stops with invalid_state), and neither session is ever chosen as a deadlock victim.
// The accept and the cancel are written out as the lock orders they take (the trip, then the users in ascending id), so the case
// does not depend on the RPCs' other rules. Fictitious members (ids b43a0000-…), removed before and after. Needs the local stack.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB_CONTAINER, psql } from '../security/db.ts';
import { withoutScheduledJobs } from './scheduled-jobs.ts';

const END = '@@B43-END@@';
const Q = 'b43a0000-0000-4000-8000-000000000001'; // the driver, the lower id: an accept takes Q's lock first
const P = 'b43a0000-0000-4000-8000-000000000002'; // the member whose deletion runs
const TRIP = 'b43a0000-0000-4000-8000-000000001001';

class Session {
  private readonly proc: ChildProcessWithoutNullStreams;
  private out = '';
  private err = '';
  private waiting: ((text: string) => void) | null = null;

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
      const at = this.out.indexOf(END);
      if (at >= 0 && this.waiting !== null) {
        const text = this.out.slice(0, at).trim();
        this.out = this.out.slice(at + END.length).replace(/^\r?\n/, '');
        const resolve = this.waiting;
        this.waiting = null;
        resolve(text);
      }
    });
    this.proc.stderr.on('data', (chunk: string) => {
      this.err += chunk;
    });
  }

  /** Sends SQL; resolves with what it printed, or rejects with what it wrote to stderr. */
  run(sql: string): Promise<string> {
    if (this.waiting !== null) throw new Error(`${this.name}: a run is still pending`);
    return new Promise((resolve, reject) => {
      this.waiting = (text) => {
        // psql's error text comes on its own stream: give it a moment to arrive.
        setTimeout(() => {
          if (this.err !== '') {
            const err = this.err;
            this.err = '';
            reject(new Error(`${this.name}: ${err}`));
          } else resolve(text);
        }, 150);
      };
      this.proc.stdin.write(`${sql}\n\\echo ${END}\n`);
    });
  }

  async begin(): Promise<void> {
    await this.run(`set application_name = 'b43-race-${this.name}';\nbegin;`);
  }

  async close(): Promise<void> {
    if (this.proc.exitCode !== null) return;
    const exited = new Promise((resolve) => this.proc.once('exit', resolve));
    this.proc.stdin.end();
    const timer = setTimeout(() => this.proc.kill(), 5_000);
    await exited;
    clearTimeout(timer);
  }
}

async function waitingOnLock(name: string): Promise<string> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const wait = psql(
      `select coalesce((select wait_event_type || '/' || wait_event from pg_catalog.pg_stat_activity
        where application_name = 'b43-race-${name}' and wait_event_type = 'Lock'), '-');`,
    ).trim();
    if (wait !== '-') return wait;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`${name} never waited on a lock within 10 s`);
}

const lock = (uid: string): string =>
  `select pg_catalog.pg_advisory_xact_lock(private.lock_key('user', '${uid}'));`;

function cleanUp(): void {
  psql(`select pg_catalog.pg_terminate_backend(pid) from pg_catalog.pg_stat_activity
    where application_name like 'b43-race-%' and pid <> pg_catalog.pg_backend_pid();`);
  psql(`
begin;
delete from realtime.messages where topic like 'trip:b43a0000-%' or topic like 'user:b43a0000-%';
delete from private.notification_outbox where recipient_id::text like 'b43a0000-%';
delete from public.notifications where user_id::text like 'b43a0000-%';
delete from public.bookings where passenger_id::text like 'b43a0000-%' or trip_id = '${TRIP}';
delete from public.trip_stops where trip_id = '${TRIP}';
delete from public.trips where id = '${TRIP}';
delete from public.profile_private where user_id::text like 'b43a0000-%';
delete from public.profiles where id::text like 'b43a0000-%';
delete from auth.users where id::text like 'b43a0000-%';
commit;`);
}

const setUp = `
insert into auth.users (id, email, raw_app_meta_data)
select m, 'race-' || right(m::text, 4) || '@race.demo.usj.test', '{"provider": "keycloak"}' from unnest(array['${Q}'::uuid, '${P}'::uuid]) as m;
insert into public.profiles (id, first_name, last_name, badge)
select u.id, 'Race', 'Member ' || right(u.id::text, 2), 'student' from auth.users as u where u.id::text like 'b43a0000-%';
insert into public.profile_private (user_id, account_status, onboarded_at, badge_source)
select u.id, 'active', now() - interval '30 days', 'idp_role' from auth.users as u where u.id::text like 'b43a0000-%';
with d as (select ((now() at time zone 'Asia/Beirut')::date + 3 + time '07:30') at time zone 'Asia/Beirut' as dep),
c as (select * from public.campuses where code = 'CST')
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_version)
select '${TRIP}', (d.dep at time zone 'Asia/Beirut')::date, '${Q}', c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', d.dep,
  d.dep + interval '40 minutes', d.dep + interval '25 minutes', d.dep + interval '70 minutes', 3, 1 from d, c;
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select t.id, 0, 'origin'::public.stop_kind, null::uuid, t.home_pin, t.home_label, t.departure_at from public.trips as t where t.id = '${TRIP}'
union all
select t.id, 1, 'destination', null, c.location, c.short_name, t.planned_arrival_at
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id = '${TRIP}';`;

withoutScheduledJobs();

describe('B43 deletion against an accept and a driver cancel', () => {
  const sessions: Session[] = [];
  const open = (name: string): Session => {
    const s = new Session(name);
    sessions.push(s);
    return s;
  };

  beforeAll(() => {
    cleanUp();
    psql(setUp);
  });
  afterAll(async () => {
    await Promise.all(sessions.map((s) => s.close()));
    cleanUp();
  });

  // 27 Dec: pg_cron's complete-deletions ran at 06:20:00 in the middle of a case here, which then waited on the audit chain.
  it("runs with the database's scheduled jobs paused, so none acts in the middle of a race", () => {
    expect(psql('select count(*) from cron.job where active;').trim()).toBe('0');
  });

  it('a seat accepted while the deletion waits for a user lock is retried, never deadlocked', async () => {
    // The accept: the trip first, then the users in ascending id (Q, then P), and a seat of P on the trip; not yet committed.
    const accept = open('accept');
    await accept.begin();
    await accept.run(`select 1 from public.trips where id = '${TRIP}' for update;
${lock(Q)}
${lock(P)}
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, confirmed_at, edit_seq_seen)
select t.id, '${P}', t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at, t.window_end_at, now(), t.edit_seq
from public.trips as t where t.id = '${TRIP}';
update public.trips set seats_booked = 1 where id = '${TRIP}';`);
    // The deletion: sees no seat of P yet, so locks no trip, and waits for P's lock, which the accept holds.
    const deletion = open('deletion');
    await deletion.begin();
    const deleted = deletion.run(`select private.deletion_effects('${P}', now());`).then(
      (text) => `ok:${text}`,
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );
    expect(await waitingOnLock('deletion')).toBe('Lock/advisory');
    // The driver's cancel of the trip: holds the trip, then wants P's lock.
    const cancel = open('cancel');
    await cancel.begin();
    const cancelled = cancel
      .run(`select 1 from public.trips where id = '${TRIP}' for update;\n${lock(P)}`)
      .then(
        () => 'ok',
        (error: unknown) => (error instanceof Error ? error.message : String(error)),
      );
    expect(await waitingOnLock('cancel')).toMatch(/^Lock\/(transactionid|tuple)$/);
    await accept.run('commit;');
    const [deletionAnswer, cancelAnswer] = await Promise.all([deleted, cancelled]);
    expect(deletionAnswer).not.toMatch(/deadlock/);
    expect(cancelAnswer).not.toMatch(/deadlock/);
    // The deletion saw a seat on a trip it had not locked and stopped whole, for the caller to try again.
    expect(deletionAnswer).toMatch(/seat_appeared/);
    await deletion.run('rollback;');
    await cancel.run('rollback;');
    expect(
      psql(
        `select count(*) from public.bookings where trip_id = '${TRIP}' and status = 'confirmed';`,
      ).trim(),
    ).toBe('1');
  }, 60_000);
});
