-- B34 (design 05 S0-122; 03 §3.20 "Lock-screen text is always generic"): svc.outbox_claim hands notify-dispatch the
-- trip's departure instant and the recipient's role beside the generic key, so the lock-screen text can say the
-- trip's day and time ("Your Mon 07:30 trip has an update") and nothing else: never a name, a place, an amount, a
-- message text or the inbox ctx. A row with no trip carries null for both. Fictitious personas; rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(12);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- T1 is U-DRV's trip (the B28 fixtures); the passenger U-ACC rides it, the driver U-DRV drives it.
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-ACC'), 'ExponentPushToken[b34t-acc]', 'android', '1.0.0'),
       (pg_temp.uid('U-DRV'), 'ExponentPushToken[b34t-drv]', 'ios', '1.0.0');
select private.emit('request.accepted', pg_temp.uid('U-ACC'),
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001'), 'b34t:acc');
select private.emit('request.created', pg_temp.uid('U-DRV'),
  jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001'), 'b34t:drv');
-- A message event's ctx holds the conversation id alone (08 §9.3, B35): the trip comes through the conversation.
select private.emit('message.new', pg_temp.uid('U-ACC'),
  jsonb_build_object('conversation_id', 'a3500000-0000-4000-8000-000000000001'), 'b34t:msg-acc');
select private.emit('message.new', pg_temp.uid('U-DRV'),
  jsonb_build_object('conversation_id', 'a3500000-0000-4000-8000-000000000001'), 'b34t:msg-drv');
select private.emit('moderation.warned', pg_temp.uid('U-ACC'), '{}', 'b34t:none');
select private.emit('request.accepted', pg_temp.uid('U-ACC'),
  jsonb_build_object('trip_id', 'not-a-uuid'), 'b34t:bad');

-- Runs one statement as a persona and keeps its effects (as 13-push-outbox does); the owner again afterwards.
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

create temporary table claimed on commit drop as
select pg_temp.run_as('svc', $$select svc.outbox_claim(100)$$) as v;

create function pg_temp.row_of(p_key text) returns jsonb
language sql stable as $$
  select e from claimed as c, jsonb_array_elements(c.v) as e
  where (e ->> 'id')::bigint = (select o.id from private.notification_outbox as o where o.dedupe_key = p_key)
$$;

select is((pg_temp.row_of('b34t:acc') ->> 'trip_at')::timestamptz,
  (select t.departure_at from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'a trip event carries the trip''s departure instant');
select is(pg_temp.row_of('b34t:acc') ->> 'role', 'passenger', 'a passenger recipient is told as one');
select is(pg_temp.row_of('b34t:drv') ->> 'role', 'driver', 'the trip''s driver is told as the driver');
select is(pg_temp.row_of('b34t:none') -> 'trip_at', 'null'::jsonb, 'an event with no trip has a null departure');
select is(pg_temp.row_of('b34t:none') -> 'role', 'null'::jsonb, 'and a null role');
select is(pg_temp.row_of('b34t:bad') -> 'trip_at', 'null'::jsonb, 'a ctx trip id that is no uuid reads as no trip, never an error');
select is((pg_temp.row_of('b34t:msg-acc') ->> 'trip_at')::timestamptz,
  (select t.departure_at from public.trips as t join public.conversations as c on c.trip_id = t.id
    where c.id = 'a3500000-0000-4000-8000-000000000001'),
  'a message event finds its trip through the conversation');
select is(pg_temp.row_of('b34t:msg-acc') ->> 'role', 'passenger', 'a message to the passenger says passenger');
select is(pg_temp.row_of('b34t:msg-drv') ->> 'role', 'driver', 'a message to the driver says driver');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.row_of('b34t:acc')) as k),
  array['attempt', 'collapse_key', 'deep_link', 'generic_key', 'id', 'notification_id', 'priority', 'role', 'tokens',
    'trip_at', 'type'],
  'a claimed row adds only the departure instant and the role: no name, place, amount, text or inbox ctx');
select is((select count(*)::int from claimed as c, jsonb_array_elements(c.v) as e
  where e ->> 'generic_key' = 'push.trip_update' and e ? 'ctx'), 0, 'the inbox ctx is never handed over');
select is(pg_temp.run_as('svc', $$select svc.outbox_claim(100)$$), '[]', 'a second claim finds nothing');

select * from finish();
rollback;
