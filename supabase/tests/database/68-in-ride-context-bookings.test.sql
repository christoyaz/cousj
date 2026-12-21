-- B33, the bookings branch (3) of private.in_ride_context (design 02 §5.3 "the same trip: driver and passenger, or two
-- passengers, with live bookings"; 08 §6.4 lines 1 and 3; DM-5, DM-7, DM-8). A booking that is not cancelled, or was
-- cancelled less than 24 h ago, links the driver of its trip and the passenger, and links two passengers of one trip
-- (both bookings live). The fixtures already link the driver to U-ACC and U-CXL through conversations (branch 2), so
-- every conversation is first purged here: only branch (3) is then under test. T1 (a2800...01): U-DRV drives it;
-- U-ACC holds B1 (confirmed); U-CXL's seat B2 was cancelled by the passenger 1 h ago. T2 (a2800...02): U-BLK's seat B3
-- was cancelled by the driver 2 h ago, across a block. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(38);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- private.in_ride_context(viewer, subject), called as the owner: the text of the answer.
create function pg_temp.ctx(p_viewer text, p_subject text) returns text
language sql as $$ select private.in_ride_context(pg_temp.uid(p_viewer), pg_temp.uid(p_subject))::text $$;

-- The consumers behind it: profiles_select (rows read) and get_person_card (the first name, or the SQLSTATE).
create function pg_temp.profile_rows(p_viewer text, p_subject text) returns text
language plpgsql as $$
declare
  v text;
  v_id uuid := pg_temp.uid(p_subject);
begin
  perform tests.authenticate_as(p_viewer);
  select count(*)::text into v from public.profiles where id = v_id;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.card(p_viewer text, p_subject text) returns text
language plpgsql as $$
declare
  v text;
  v_state text;
  v_id uuid := pg_temp.uid(p_subject);
begin
  begin
    perform tests.authenticate_as(p_viewer);
    select (public.get_person_card(v_id)) ->> 'first_name' into v;
    raise exception using errcode = 'P0099', message = coalesce(v, '<null>');
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v = message_text;
    when others then
      get stacked diagnostics v_state = returned_sqlstate;
      v := v_state;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- A booking's state set as the owner with the status trigger off for this write only: the state is the question, not
-- the way to it. p_status null keeps the status; p_ago null leaves cancelled_at null (a seat that is not cancelled).
create function pg_temp.set_booking(p_id text, p_status text, p_ago interval) returns void
language plpgsql as $$
begin
  alter table public.bookings disable trigger bookings_status;
  update public.bookings set status = coalesce(p_status, status::text)::public.booking_status,
    cancelled_at = case when p_ago is null then null else now() - p_ago end
  where id = p_id::uuid;
  alter table public.bookings enable trigger bookings_status;
end;
$$;

set constraints all immediate; -- deferred triggers fire inside each write, so the trigger can be re-enabled

-- Branch (2) off: every conversation is past its purge.
update public.conversations set read_only_at = now() - interval '2 days', purge_after = now() - interval '1 day';

-- 1. The fixtures: the driver and the passengers of T1, with every thread purged.
select is(pg_temp.ctx('U-DRV', 'U-ACC'), 'true', 'driver to passenger: U-ACC holds a confirmed seat on U-DRV''s T1');
select is(pg_temp.ctx('U-ACC', 'U-DRV'), 'true', 'passenger to driver');
select is(pg_temp.ctx('U-DRV', 'U-CXL'), 'true', 'driver to a passenger cancelled 1 h ago');
select is(pg_temp.ctx('U-CXL', 'U-DRV'), 'true', 'a passenger cancelled 1 h ago to the driver');
select is(pg_temp.ctx('U-ACC', 'U-CXL'), 'true', 'two passengers of T1, both seats live (one cancelled 1 h ago)');
select is(pg_temp.ctx('U-CXL', 'U-ACC'), 'true', 'and the other way round');
select is(pg_temp.ctx('U-ACC', 'U-ACC'), 'true', 'self');

-- 2. Nobody else comes in: strangers, staff, another trip's passenger, a request that is not pending.
select is(pg_temp.ctx('U-UNR', 'U-ACC'), 'false', 'a stranger does not reach a passenger');
select is(pg_temp.ctx('U-ACC', 'U-UNR'), 'false', 'a passenger does not reach a stranger');
select is(pg_temp.ctx('U-UNR', 'U-DRV'), 'false', 'a stranger does not reach the driver');
select is(pg_temp.ctx('MOD', 'U-ACC'), 'false', 'staff are in no ride context (DM-9)');
select is(pg_temp.ctx('U-ACC', 'MOD'), 'false', 'and no member reaches staff this way');
select is(pg_temp.ctx('U-ACC', 'U-BLK'), 'false', 'U-ACC (T1) and U-BLK (T2, cancelled 2 h ago) are on different trips');
select is(pg_temp.ctx('U-BLK', 'U-ACC'), 'false', 'and the other way round');

-- 3. The 24 h boundary, for the driver and for the co-passenger: strictly under counts, exactly 24 h does not.
select pg_temp.set_booking('a3300000-0000-4000-8000-000000000002', null, interval '23 hours 59 minutes');
select is(pg_temp.ctx('U-DRV', 'U-CXL'), 'true', 'cancelled 23 h 59 min ago: the driver still reaches U-CXL');
select pg_temp.set_booking('a3300000-0000-4000-8000-000000000002', null, interval '24 hours');
select is(pg_temp.ctx('U-DRV', 'U-CXL'), 'false', 'cancelled exactly 24 h ago: the driver no longer does');
select is(pg_temp.ctx('U-CXL', 'U-DRV'), 'false', 'nor U-CXL the driver');
select is(pg_temp.ctx('U-ACC', 'U-CXL'), 'false', 'nor a co-passenger U-CXL (that booking is not live)');
select is(pg_temp.ctx('U-CXL', 'U-ACC'), 'false', 'nor U-CXL the co-passenger (own booking not live)');
select is(pg_temp.ctx('U-DRV', 'U-ACC'), 'true', 'the confirmed seat is unaffected');
select pg_temp.set_booking('a3300000-0000-4000-8000-000000000002', 'cancelled_by_driver', interval '1 hour');
select is(pg_temp.ctx('U-ACC', 'U-CXL'), 'true', 'cancelled_by_driver 1 h ago: live');
select pg_temp.set_booking('a3300000-0000-4000-8000-000000000002', 'cancelled_by_system', interval '1 hour');
select is(pg_temp.ctx('U-DRV', 'U-CXL'), 'true', 'cancelled_by_system 1 h ago: live');

-- 4. Every state after the seat is taken stays live (08 §6.4: "not cancelled").
select pg_temp.set_booking('a3300000-0000-4000-8000-000000000001', 'completed', null);
select is(pg_temp.ctx('U-DRV', 'U-ACC'), 'true', 'a completed seat still links the driver');
select pg_temp.set_booking('a3300000-0000-4000-8000-000000000001', 'no_show', null);
select is(pg_temp.ctx('U-ACC', 'U-DRV'), 'true', 'a no_show seat still links the passenger to the driver');
select pg_temp.set_booking('a3300000-0000-4000-8000-000000000001', 'confirmed', null);

-- 5. DM-7: a block, either way, ends every branch, among passengers and with the driver.
savepoint blocks;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-CXL'));
select is(pg_temp.ctx('U-ACC', 'U-CXL'), 'false', 'U-ACC blocked U-CXL: no context between them');
select is(pg_temp.ctx('U-CXL', 'U-ACC'), 'false', 'and none the other way');
select is(pg_temp.ctx('U-DRV', 'U-ACC'), 'true', 'the driver still reaches U-ACC (no block there)');
rollback to savepoint blocks;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(pg_temp.ctx('U-ACC', 'U-DRV'), 'false', 'the driver blocked U-ACC: none (a block outranks the seat)');
select is(pg_temp.ctx('U-DRV', 'U-ACC'), 'false', 'and none the other way');
rollback to savepoint blocks;
select is(pg_temp.ctx('U-BLK', 'U-DRV'), 'false', 'U-BLK: a seat cancelled 2 h ago across the driver''s block: none');

-- 6. DM-8 and 03 §1.2: a subject who is banned, deleting or suspended, and a viewer who is not active, end it.
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
  where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.ctx('U-DRV', 'U-ACC'), 'false', 'a suspended subject is out of the context');
select is(pg_temp.ctx('U-ACC', 'U-DRV'), 'false', 'a suspended viewer is not an active member');
update public.profile_private set account_status = 'banned', suspended_until = null where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.ctx('U-CXL', 'U-ACC'), 'false', 'a banned subject is out of the co-passenger''s context');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.ctx('U-CXL', 'U-ACC'), 'true', 'active again: back');

-- 7. The consumers follow: another member's profile row and person card open for a seat on the same trip, not for a stranger.
select is(pg_temp.profile_rows('U-ACC', 'U-CXL'), '1', 'profiles_select: U-ACC reads co-passenger U-CXL');
select is(pg_temp.card('U-ACC', 'U-CXL'), (select p.first_name from public.profiles as p where p.id = pg_temp.uid('U-CXL')),
  'get_person_card: the co-passenger''s card is returned');
select is(pg_temp.card('U-UNR', 'U-CXL'), 'PT404', 'get_person_card: a stranger gets not_found');
select is(pg_temp.profile_rows('U-UNR', 'U-CXL'), '0', 'profiles_select: a stranger reads no row');

select * from finish();
rollback;
