-- B34 follow-up (design 03 §3.20 "Bulk operations", DL-17): a push that stands for several events of one operation
-- (a series cancelled over many trips, one push per recipient) must not name one trip's day and time. The outbox row
-- is inserted by the operation's first event, so svc.outbox_claim used that first event's trip and the lock screen
-- said "Your Mon 07:30 trip has an update" about a series. Now private.emit marks the row `bulk` when a second event
-- arrives under the same push key, and svc.outbox_claim hands a bulk row no trip instant and no role, so the
-- dispatcher sends the generic line. A push for one event keeps its trip's time. Fictitious personas; rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(14);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-ACC'), 'ExponentPushToken[b34b-acc]', 'android', '1.0.0'),
       (pg_temp.uid('U-DRV'), 'ExponentPushToken[b34b-drv]', 'ios', '1.0.0'),
       (pg_temp.uid('U-REQ'), 'ExponentPushToken[b34b-req]', 'android', '1.0.0');

-- U-ACC: one operation cancels two trips, so two inbox rows and one push, under the operation's push key.
select private.emit('trip.cancelled', pg_temp.uid('U-ACC'),
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001'), 'b34b:acc:1',
  p_push_key => 'series:b3400000-0000-4000-8000-0000000000b1:' || pg_temp.uid('U-ACC')::text);
select private.emit('trip.cancelled', pg_temp.uid('U-ACC'),
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000002'), 'b34b:acc:2',
  p_push_key => 'series:b3400000-0000-4000-8000-0000000000b1:' || pg_temp.uid('U-ACC')::text);
-- U-DRV: the same kind of operation, but it reaches this member through one trip only: one event, one push.
select private.emit('trip.cancelled', pg_temp.uid('U-DRV'),
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001'), 'b34b:drv:1',
  p_push_key => 'series:b3400000-0000-4000-8000-0000000000b1:' || pg_temp.uid('U-DRV')::text);
-- U-REQ: no operation at all; the same event again changes nothing (03 RC-22), so it is never taken for a bulk push.
select private.emit('trip.cancelled', pg_temp.uid('U-REQ'),
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001'), 'b34b:req:1');
select private.emit('trip.cancelled', pg_temp.uid('U-REQ'),
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001'), 'b34b:req:1');

create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  execute p_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- The outbox row of an event, by the key it was queued under (a fixture may have queued others for the same member).
create function pg_temp.pk(p_user text) returns text
language sql stable as $$
  select 'series:b3400000-0000-4000-8000-0000000000b1:' || pg_temp.uid(p_user)::text
$$;
create function pg_temp.bulk_of(p_key text) returns boolean
language sql stable as $$
  -- Read through to_jsonb so that a database without the column fails these assertions, not the function's creation.
  select (to_jsonb(o) ->> 'bulk')::boolean from private.notification_outbox as o where o.dedupe_key = p_key
$$;

select has_column('private', 'notification_outbox', 'bulk', 'the outbox row says whether its push stands for several events');
select col_not_null('private', 'notification_outbox', 'bulk', 'bulk is never null');
select col_default_is('private', 'notification_outbox', 'bulk', 'false', 'a row is not bulk until a second event joins it');

select is((select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid('U-ACC')
    and n.dedupe_key like 'b34b:acc:%'), 2, 'each cancelled trip keeps its inbox row');
select is((select count(*)::int from private.notification_outbox as o where o.dedupe_key = pg_temp.pk('U-ACC')), 1,
  'and the member gets one push for the operation (DL-17)');
select is(pg_temp.bulk_of(pg_temp.pk('U-ACC')), true, 'a second event under the push key marks that push as bulk');
select is(pg_temp.bulk_of(pg_temp.pk('U-DRV')), false, 'an operation that reaches a member through one event is not bulk');
select is(pg_temp.bulk_of('b34b:req:1'), false, 'the same event again is not a second event');

create temporary table claimed on commit drop as
select pg_temp.run_as('svc', $$select svc.outbox_claim(100)$$) as v;

create function pg_temp.row_of(p_key text) returns jsonb
language sql stable as $$
  select e from claimed as c, jsonb_array_elements(c.v) as e
  where (e ->> 'id')::bigint = (select o.id from private.notification_outbox as o where o.dedupe_key = p_key)
$$;

select is(pg_temp.row_of(pg_temp.pk('U-ACC')) -> 'trip_at', 'null'::jsonb,
  'a bulk push carries no trip instant: it would name the first trip only');
select is(pg_temp.row_of(pg_temp.pk('U-ACC')) -> 'role', 'null'::jsonb, 'and no role');
select is(pg_temp.row_of(pg_temp.pk('U-ACC')) ->> 'generic_key', 'push.trip_update', 'it is still the generic trip-update line');
select is((pg_temp.row_of(pg_temp.pk('U-DRV')) ->> 'trip_at')::timestamptz,
  (select t.departure_at from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'a push for one event still names that trip''s instant');
select is(pg_temp.row_of(pg_temp.pk('U-DRV')) ->> 'role', 'driver', 'and the recipient''s role');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.row_of(pg_temp.pk('U-ACC'))) as k),
  array['attempt', 'collapse_key', 'deep_link', 'generic_key', 'id', 'notification_id', 'priority', 'role', 'tokens',
    'trip_at', 'type'],
  'a bulk row has the same keys as any other: only the two values are null');

select * from finish();
rollback;
