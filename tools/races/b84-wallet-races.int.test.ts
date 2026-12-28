// B84, X6 (design 03 §3.19, §5 RC-19; 09 T-W-11): the wallet's two races, with two sessions on the local
// database. A hold in flight and the kill switch wait for each other, whichever comes first; and two holds that the
// balance covers only once leave one. The hold is private.wallet_hold, what the booking's trigger runs. Fictitious
// members (ids b84a0000-…), removed before and after. Needs the local stack.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DB_CONTAINER, psql } from '../security/db.ts';
import { withoutScheduledJobs } from './scheduled-jobs.ts';

const END = '@@B84-END@@';
const id = (n: number): string => `b84a0000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
const DRIVER = id(1);
const PASSENGER = id(2);
const [SEAT_A, SEAT_B] = [id(301), id(302)];
const OURS = "like 'b84a0000-%'";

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
    await this.run(`set application_name = 'b84-race-${this.name}';\nbegin;`);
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

const owner = (sql: string): string => psql(sql).trim();

// The wallet's tables are append-only by trigger: the owner alone removes our rows, the newest of the chain.
function cleanUp(): void {
  psql(`select pg_catalog.pg_terminate_backend(pid) from pg_catalog.pg_stat_activity
    where application_name like 'b84-race-%' and pid <> pg_catalog.pg_backend_pid();`);
  psql(`
begin;
set local session_replication_role = replica;
create temporary table ours on commit drop as
  select distinct l.journal_id as id from wallet.wallet_ledger as l
  join wallet.wallet_accounts as a on a.id = l.account_id where a.owner_id::text ${OURS};
delete from wallet.wallet_holds where booking_id::text ${OURS};
delete from wallet.wallet_ledger where journal_id in (select o.id from ours as o);
delete from wallet.wallet_journals where id in (select o.id from ours as o);
delete from wallet.wallet_accounts where owner_id::text ${OURS};
update wallet.wallet_accounts as a set balance_minor =
  coalesce((select sum(l.amount_minor) from wallet.wallet_ledger as l where l.account_id = a.id), 0)
where a.owner_id is null;
-- Back to the triggers and foreign keys, so that what hangs from a trip or a member goes with it.
set local session_replication_role = origin;
delete from realtime.messages where topic like 'user:b84a0000-%' or topic like 'trip:b84a0000-%';
delete from wallet.wallet_accounts as a where a.owner_id is null
  and not exists (select 1 from wallet.wallet_ledger as l where l.account_id = a.id);
delete from private.notification_outbox where recipient_id::text ${OURS};
delete from public.notifications where user_id::text ${OURS};
delete from public.bookings where id::text ${OURS};
delete from public.trips where id::text ${OURS};
delete from public.profile_private where user_id::text ${OURS};
delete from public.profiles where id::text ${OURS};
delete from auth.users where id::text ${OURS};
commit;`);
}

// A driver, a passenger, and two booked seats of 2.30 on two days, neither held yet.
const seat = (booking: string, trip: number, days: number): string => `
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_version)
select '${id(trip)}', (d.dep at time zone 'Asia/Beirut')::date, '${DRIVER}', c.id, 'to_campus',
  'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', d.dep, d.dep + interval '40 minutes', d.dep + interval '25 minutes',
  d.dep + interval '70 minutes', 3, 1
from (select now() + interval '${String(days)} days' as dep) as d, public.campuses as c where c.code = 'CST';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select '${booking}', t.id, '${PASSENGER}', t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at,
  t.window_end_at, now(), t.edit_seq from public.trips as t where t.id = '${id(trip)}';
set session_replication_role = replica;
update public.bookings set price_locked_minor = 230 where id = '${booking}';
set session_replication_role = origin;`;

const setUp = `
insert into auth.users (id, email, raw_app_meta_data)
select m, 'race-' || right(m::text, 4) || '@race.demo.usj.test', '{"provider": "keycloak"}'
from unnest(array['${DRIVER}'::uuid, '${PASSENGER}']) as m;
insert into public.profiles (id, first_name, last_name, badge, is_demo)
values ('${DRIVER}', 'Race', 'Driver', 'student', true), ('${PASSENGER}', 'Race', 'Rider', 'student', true);
insert into public.profile_private (user_id, account_status, onboarded_at, badge_source)
select m, 'active', now() - interval '30 days', 'idp_role' from unnest(array['${DRIVER}'::uuid, '${PASSENGER}']) as m;
${seat(SEAT_A, 101, 2)}
${seat(SEAT_B, 102, 3)}`;

const hold = (booking: string): string => `select private.wallet_hold('${booking}') is not null;`;
const SWITCH_OFF = `update public.app_settings set value = 'false'::jsonb where key = 'wallet.enabled';`;
const holds = (): string =>
  owner(`select coalesce(string_agg(h.status::text || ':' || h.returned_minor::text, ',' order by h.booking_id), 'none')
    from wallet.wallet_holds as h where h.booking_id::text ${OURS};`);
const money = (): string =>
  owner(`select string_agg(a.balance_minor::text, '/' order by a.kind) from wallet.wallet_accounts as a
    where a.owner_id = '${PASSENGER}';`);

/** Resolves once the named session is waiting on a lock: the order of a race is seen, never slept for. */
async function waitingOnLock(name: string): Promise<void> {
  for (let i = 0; i < 100; i += 1) {
    const waiting = owner(`select count(*) from pg_catalog.pg_stat_activity
      where application_name = 'b84-race-${name}' and wait_event_type = 'Lock';`);
    if (waiting === '1') return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${name} never waited on a lock`);
}

withoutScheduledJobs();

describe('B84 the wallet races', () => {
  const sessions: Session[] = [];
  const open = async (name: string): Promise<Session> => {
    const s = new Session(name);
    sessions.push(s);
    await s.begin();
    return s;
  };
  let wasOn = 'false';

  beforeAll(() => {
    wasOn = owner(`select value::text from public.app_settings where key = 'wallet.enabled';`);
    // Switching off returns every open hold, so this never runs beside money that is not its own.
    const others = owner(
      `select count(*) from wallet.wallet_holds as h where h.status <> 'settled' and h.payer_id::text not ${OURS};`,
    );
    if (wasOn !== 'false' || others !== '0') {
      throw new Error('run this on a reset local database: paid rides are on, or a hold is open');
    }
  });
  beforeEach(() => {
    cleanUp();
    psql(setUp);
    psql(`update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';`);
  });
  afterEach(async () => {
    await Promise.all(sessions.splice(0).map((s) => s.close()));
    cleanUp();
  });
  afterAll(() => {
    psql(`update public.app_settings set value = '${wasOn}'::jsonb where key = 'wallet.enabled';`);
  });

  it('a hold in flight makes the switch wait, then the new hold is returned too (T-W-11)', async () => {
    const accepting = await open('accepting');
    expect(await accepting.run(hold(SEAT_A))).toBe('t');
    const switching = await open('switching');
    const off = switching.run(SWITCH_OFF);
    await waitingOnLock('switching');
    await accepting.run('commit;');
    await off;
    await switching.run('commit;');
    expect(holds()).toBe('settled:230');
    expect(money()).toBe('2000/0');
  });

  it('a switch in flight makes the hold wait, and then nothing is set aside', async () => {
    const switching = await open('switching');
    await switching.run(SWITCH_OFF);
    const accepting = await open('accepting');
    const taken = accepting.run(hold(SEAT_A));
    await waitingOnLock('accepting');
    await switching.run('commit;');
    expect(await taken).toBe('f');
    await accepting.run('commit;');
    expect(holds()).toBe('none');
  });

  it('two holds that the balance covers once leave one (no overdraft, 03 §3.19)', async () => {
    psql(`select private.wallet_seed('${PASSENGER}');
      select private.post_journal('admin_adjust', 'race:' || gen_random_uuid()::text, 'adjustment', '${PASSENGER}',
        jsonb_build_array(
          jsonb_build_object('account', private.wallet_account('${PASSENGER}', 'user_available'), 'amount', -1700),
          jsonb_build_object('account', private.wallet_account(null, 'platform_suspense'), 'amount', 1700)),
        '${DRIVER}', 'race set-up');`);
    const first = await open('first');
    expect(await first.run(hold(SEAT_A))).toBe('t');
    const second = await open('second');
    const taken = second.run(hold(SEAT_B));
    const refused = expect(taken).rejects.toThrow(/wallet_accounts_no_overdraft/);
    await waitingOnLock('second');
    await first.run('commit;');
    await refused;
    expect(holds()).toBe('held:0');
    expect(money()).toBe('70/230');
  });
});
