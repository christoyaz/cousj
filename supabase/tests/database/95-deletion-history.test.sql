-- B43 (PT-PRIV-02 follow-up, design 03: the words a deleted member wrote always go): the trip-change history keeps, in
-- trip_changes.fields, the old and new notes and place name of an edit. When the driver's profile goes, those words go too: notes
-- become [null, null]; the place name becomes ["—", "—"], on a ridden trip too (the trip's own place name stays there, the history's does
-- not: nobody needs the old and new names of an edit). The row keeps
-- its id, time, actor, changed_by, edit_seq, shifted stops and every other field, and the append-only guard is not loosened: the
-- delete-and-reinsert uses the retention job's own exception for one statement, which is off again afterwards. Fictitious only; rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(20);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.flip(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.erase(p_code text) returns text language plpgsql as $$
begin
  perform pg_temp.flip(format($q$ update public.profile_private set deletion_requested_at = now() - interval '5 days' where user_id = %L $q$,
    pg_temp.uid(p_code)));
  return svc.delete_account(pg_temp.uid(p_code), now() + interval '11 days') ->> 'user_id';
end;
$$;

-- T1 was ridden (B1 completed), T2 was not. Edits with words and without, on both trips.
select pg_temp.flip($q$ update public.bookings set status = 'completed' where id = 'a3300000-0000-4000-8000-000000000001' $q$);
insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields, shifted_stops, created_at)
select t.id, v.seq, t.driver_id, 'member', v.fields::jsonb, v.shifted::jsonb, timestamptz '2026-12-01 10:00:00+00' + v.seq * interval '1 minute'
from public.trips as t cross join (values
  (2, '{"notes": ["Old words", "New words"], "home_label": ["Rue Fictive 1", "Rue Fictive 2"], "seats_total": [3, 2]}', '[{"stop_id": "s1", "shift_s": 60}]'),
  (3, '{"seats_total": [2, 1], "price_mode": ["free", "free"]}', '[]'),
  (4, '{"home_label": ["Rue Fictive 2", "Rue Fictive 3"]}', '[]')) as v(seq, fields, shifted)
where t.id = 'a2800000-0000-4000-8000-000000000001';
insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields, shifted_stops, created_at)
select t.id, 4, t.driver_id, 'member', '{"home_label": ["Rue Fictive 9", "Rue Fictive 10"]}'::jsonb, '[]', timestamptz '2026-12-03 10:00:00+00'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields, shifted_stops, created_at)
select t.id, 3, t.driver_id, 'member', '{"notes": ["Words on a quiet trip", null], "home_label": ["Rue Fictive 7", "Rue Fictive 8"], "pin": [100, 250]}'::jsonb,
  '[]', timestamptz '2026-12-02 10:00:00+00'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
create temp table before_rows as select c.id, c.trip_id, c.edit_seq, c.changed_by, c.actor, c.shifted_stops, c.created_at from public.trip_changes as c;
grant select on before_rows to public;

select is((select count(*) from public.trip_changes as c where c.fields::text like '%Fictive%' or c.fields::text like '%words%'), 4::bigint,
  'before: four history rows hold words or place names');

select is(pg_temp.erase('U-BLK'), pg_temp.uid('U-BLK')::text, 'a passenger is deleted first');
select is((select count(*) from public.trip_changes as c where c.fields::text like '%Fictive%' or c.fields::text like '%words%' or c.fields::text like '%Words%'),
  4::bigint, 'and the history of the driver''s trips is not touched: only the driver''s own deletion reaches it');
select pg_temp.flip($q$ update public.reports set status = 'dismissed', closed_at = now() where target_user_id = (select user_id from tests.personas where code = 'U-DRV') $q$);
select is(pg_temp.erase('U-DRV'), pg_temp.uid('U-DRV')::text, 'the driver is deleted');
select is((select count(*) from public.trip_changes as c where c.fields::text like '%words%' or c.fields::text like '%Words%'), 0::bigint,
  'no history row holds their words any more');
select is((select c.fields -> 'notes' from public.trip_changes as c where c.trip_id = 'a2800000-0000-4000-8000-000000000001' and c.edit_seq = 2),
  '[null, null]'::jsonb, 'a changed note is kept as a change, with nothing in it');
select is((select c.fields -> 'home_label' from public.trip_changes as c where c.trip_id = 'a2800000-0000-4000-8000-000000000001' and c.edit_seq = 2),
  '["—", "—"]'::jsonb, 'a place name goes on a trip somebody rode too (the trip''s own stays, the history''s names do not)');
select is((select c.fields -> 'home_label' from public.trip_changes as c where c.trip_id = 'a2800000-0000-4000-8000-000000000002' and c.edit_seq = 3),
  '["—", "—"]'::jsonb, 'and on a trip nobody rode');
select is((select c.fields -> 'notes' from public.trip_changes as c where c.trip_id = 'a2800000-0000-4000-8000-000000000002' and c.edit_seq = 3),
  '[null, null]'::jsonb, 'and so are the notes, whichever side held them');
select is((select c.fields - 'notes' - 'home_label' from public.trip_changes as c where c.trip_id = 'a2800000-0000-4000-8000-000000000001' and c.edit_seq = 2),
  '{"seats_total": [3, 2]}'::jsonb, 'every other field of the row is kept');
select is((select c.fields - 'notes' - 'home_label' from public.trip_changes as c where c.trip_id = 'a2800000-0000-4000-8000-000000000002' and c.edit_seq = 3),
  '{"pin": [100, 250]}'::jsonb, 'also on the other trip');
select is((select c.fields from public.trip_changes as c where c.trip_id = 'a2800000-0000-4000-8000-000000000001' and c.edit_seq = 4),
  '{"home_label": ["—", "—"]}'::jsonb, 'a row that changed only the place name loses only that');
select is((select c.fields from public.trip_changes as c where c.trip_id = 'a2800000-0000-4000-8000-000000000002' and c.edit_seq = 4),
  '{"home_label": ["—", "—"]}'::jsonb, 'also on the trip nobody rode');
select is((select c.fields from public.trip_changes as c where c.trip_id = 'a2800000-0000-4000-8000-000000000002' and c.edit_seq = 2),
  '{"notes": [null, null]}'::jsonb, 'a row that changed only the notes (the fixture''s) loses only those, and gains nothing');
select is((select c.fields from public.trip_changes as c where c.trip_id = 'a2800000-0000-4000-8000-000000000001' and c.edit_seq = 3),
  '{"seats_total": [2, 1], "price_mode": ["free", "free"]}'::jsonb, 'a row with no words is not touched');
select is((select count(*) from before_rows as b join public.trip_changes as c using (id, trip_id, edit_seq, changed_by, actor, shifted_stops, created_at)),
  (select count(*) from before_rows), 'every row keeps its id, trip, number, editor, actor, shifted stops and time');
select is((select count(*) from public.trip_changes as c where c.id not in (select b.id from before_rows as b)), 0::bigint,
  'and no row was added');
select is(coalesce(nullif(current_setting('cousj.retention_job', true), ''), 'off'), 'off',
  'the retention setting is off again when the deletion is over');
select throws_ok($q$ delete from public.trip_changes where edit_seq = 2 $q$, 'PT403', 'forbidden',
  'so the history is still append-only: another delete in the same transaction is refused');
select throws_ok($q$ update public.trip_changes set fields = '{"notes": [null, null]}' where edit_seq = 3 $q$, 'PT403', 'forbidden',
  'and so is an update');

select * from finish();
rollback;
