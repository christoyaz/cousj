-- B44, design 03 §1.8: the calendar calls hold the series of their scope before any user lock, FOR NO KEY UPDATE and
-- not FOR UPDATE. A driver's cancel of a weekly trip holds the trip row and needs KEY SHARE on its series, so a FOR
-- UPDATE on the series (taken first, trips second) deadlocks with it, as account deletion did (81-deletion-lock-order).
-- private.lock_key and, for the delete, private.materialise_series are replaced inside this rolled-back transaction:
-- each records the series rows' lock mode, read with pgrowlocks (created and rolled back here). The order of those
-- locks cannot be read from one session, so it is read from the source: ascending series id (03 §1.8), as account
-- deletion takes the series of several drivers in one pass.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(8);
set local search_path = "$user", public, extensions;

create extension pgrowlocks with schema extensions;
create temp table series_modes (call text not null, modes text[] not null);
grant all on series_modes to public;
create or replace function private.lock_key(p_kind text, p_id uuid) returns bigint
language plpgsql volatile set search_path = ''
as $$
begin
  if p_kind = 'user' then
    insert into pg_temp.series_modes
    select coalesce(current_setting('test.phase', true), 'save'), r.modes from extensions.pgrowlocks('public.trip_series') as r;
  end if;
  return ('x' || left(md5(p_kind || ':' || p_id::text), 16))::bit(64)::bigint;
end;
$$;
create or replace function private.materialise_series(p_series_id uuid, p_now timestamptz) returns uuid[]
language plpgsql volatile set search_path = ''
as $$
begin
  insert into pg_temp.series_modes
  select 'delete', r.modes from extensions.pgrowlocks('public.trip_series') as r;
  return '{}';
end;
$$;

set local session_replication_role = replica;
delete from public.holidays;
set local session_replication_role = origin;

select tests.authenticate_as('ADM', false, false);
-- T1 is tomorrow and has a passenger: cancelling it takes the passenger's lock.
select set_config('test.phase', 'save', true);
select public.admin_upsert_holiday(jsonb_build_object('local_date', (now() at time zone 'Asia/Beirut')::date + 1,
  'campus_id', null, 'name', 'Matrix holiday', 'kind', 'public'), true, 'A reason of ten characters', false);
select set_config('test.phase', 'delete_locks', true);
select public.admin_delete_holiday((select h.id from public.holidays as h where h.name = 'Matrix holiday'),
  'A reason of ten characters');
reset role;

select ok(exists (select 1 from series_modes as m where m.call = 'save'
    and m.modes && array['For No Key Update', 'No Key Update']),
  'the save holds the series rows FOR NO KEY UPDATE when the passenger locks start');
select is((select count(*) from series_modes as m where m.call = 'save' and m.modes @> array['For Update']), 0::bigint,
  'and not FOR UPDATE, which would deadlock with a driver''s cancel of a weekly trip');
select ok(exists (select 1 from series_modes as m where m.call = 'delete'
    and m.modes && array['For No Key Update', 'No Key Update']),
  'the delete''s own series lock is FOR NO KEY UPDATE');
select is((select count(*) from series_modes as m where m.call = 'delete' and m.modes @> array['For Update']), 0::bigint,
  'and not FOR UPDATE');

select ok((select p.prosrc ~ 'order by s\.id for no key update' from pg_catalog.pg_proc as p
    where p.oid = 'public.admin_upsert_holiday'::regproc), 'the save takes the series locks in series id order');
select ok((select p.prosrc ~ 'order by s\.id for no key update' from pg_catalog.pg_proc as p
    where p.oid = 'public.admin_delete_holiday'::regproc), 'and so does the delete');

-- B37 (8e): the renewal inside each materialise_series books standing passengers, so the delete takes the trips and the user locks
-- of all its series in one pass (private.lock_series_renewal) before it makes the first of them.
select ok(exists (select 1 from series_modes as m where m.call = 'delete_locks')
    and not exists (select 1 from series_modes as m where m.call = 'delete_locks' and not (m.modes && array['For No Key Update', 'No Key Update'])),
  'every user lock the delete takes for the renewal comes with the series rows held FOR NO KEY UPDATE');
select ok((select position('lock_series_renewal' in p.prosrc) > 0
      and position('lock_series_renewal' in p.prosrc) < position('private.materialise_series' in p.prosrc)
    from pg_catalog.pg_proc as p where p.oid = 'public.admin_delete_holiday'::regproc),
  'the delete takes the renewal''s locks of every series before it makes the first one');

select * from finish();
rollback;
