-- B32 part 3a, B1a (design 02 §6.4.1, §6.4.2, §6.4.3, §12.1 IV1; 03 §3.3 PR-3, §3.4 RQ-5; 08 V-3 as amended by S0-96,
-- V-5): the links an invite needs. A pending invite comes from a pin; the inviting driver reads the pin row without its
-- point and label (which leave the column grant for every reader); a block or a closed invite ends that view; removing
-- the pin cancels its pending invites; an invite's expiry tells the driver. `create_invite` is part B1b. Fictitious
-- people and public corners only; everything rolls back.
-- covers: public.cancel_passenger_request
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(31);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs a statement as a persona: {"ok": result}, or {state, message, detail}. Always rolled back.
create function pg_temp.call(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- Runs a statement as a persona and keeps its effects: the result, or {state, message, detail}.
create function pg_temp.run(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create temp table k (name text primary key, v uuid) on commit drop;
grant all on k to public;
insert into k values ('t1', 'a2800000-0000-4000-8000-000000000001'), ('t2', 'a2800000-0000-4000-8000-000000000002'),
  ('r1', 'a3200000-0000-4000-8000-000000000001'), ('r2', 'a3200000-0000-4000-8000-000000000002'),
  ('iv1', 'a3100000-0000-4000-8000-000000000002'), ('iv2', 'a3100000-0000-4000-8000-000000000003'),
  ('iv3', 'a3100000-0000-4000-8000-000000000004');
create function pg_temp.k(p text) returns uuid language sql stable as $$ select v from k where name = p $$;

-- A pending invite from U-DRV to the owner of a pin, on a trip, as create_invite (part B1b) will write it: no point
-- (S0-96), the pin's area locality as its label (the placeholder where no place is near), expiring at
-- least(departure − 15 min, now + 12 h, the pin's expiry) (03 DL-11).
create function pg_temp.mk_invite(p_id uuid, p_trip uuid, p_pin uuid) returns void
language sql as $$
  insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_point,
    pickup_label, status, expires_at)
  select p_id, 'invite', t.id, p.passenger_id, t.driver_id, 'occurrence', p.id, null,
    coalesce(private.point_area(p.pin) ->> 'locality', '—'), 'pending',
    least(t.departure_at - interval '15 minutes', now() + interval '12 hours', p.expires_at)
  from public.trips as t join public.passenger_requests as p on p.id = p_pin where t.id = p_trip
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 02 §12.1: IV1, U-DRV's pending invite to U-INV on T1, from R1: no point, R1's area as its label.
select pg_temp.mk_invite(pg_temp.k('iv1'), pg_temp.k('t1'), pg_temp.k('r1'));
select ok(exists (select 1 from public.ride_requests as r where r.id = pg_temp.k('iv1') and r.kind = 'invite'
    and r.status = 'pending' and r.passenger_request_id = pg_temp.k('r1') and r.driver_id = pg_temp.uid('U-DRV')
    and r.passenger_id = pg_temp.uid('U-INV') and r.pickup_point is null),
  'IV1 is U-DRV''s pending invite to U-INV on T1, from R1, with no point');

-- ---------------------------------------------------------------------------------------------------------------
-- What the driver reads (02 §6.4.1, S0-96): the pin row, without its point and label; the owner reads neither either.
select is(pg_temp.call('U-DRV', format($q$select jsonb_agg(to_jsonb(x)) from (select id, status, needed_at, note
    from public.passenger_requests where id = %L) as x$q$, pg_temp.k('r1'))) #>> '{ok,0,id}', pg_temp.k('r1')::text,
  'the inviting driver reads the pin it invited from');
select is(pg_temp.call('U-DRV', format('select to_jsonb(p.pin) from public.passenger_requests as p where p.id = %L',
  pg_temp.k('r1'))) ->> 'state', '42501', 'but not its point');
select is(pg_temp.call('U-DRV', format('select to_jsonb(p.pin_label) from public.passenger_requests as p where p.id = %L',
  pg_temp.k('r1'))) ->> 'state', '42501', 'nor its label');
select is(pg_temp.call('U-INV', format('select to_jsonb(p.pin) from public.passenger_requests as p where p.id = %L',
  pg_temp.k('r1'))) ->> 'state', '42501', 'the owner reads its point through the pin RPCs, not the table (fail closed)');
select ok(position('35.6078' in pg_temp.call('U-DRV', format($q$select jsonb_agg(to_jsonb(x)) from (select id, kind,
    trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, note, status, closed_reason, expires_at,
    decided_at, created_at, updated_at, booking_id, passenger_request_id from public.ride_requests where id = %L) as x$q$,
    pg_temp.k('iv1')))::text) = 0
  and position('33.9468' in pg_temp.call('U-DRV', format($q$select jsonb_agg(to_jsonb(x)) from (select pickup_point, pickup_label
    from public.ride_requests where id = %L) as x$q$, pg_temp.k('iv1')))::text) = 0,
  'the invite row the driver reads holds no coordinate (R1''s)');
select is(pg_temp.call('U-INV', format('select to_jsonb(p.passenger_request_id) from public.ride_requests as p where p.id = %L',
  pg_temp.k('iv1'))) -> 'ok', to_jsonb(pg_temp.k('r1')::text), 'the passenger reads which pin it was invited from');
select is(pg_temp.call('U-UNR', format('select count(*)::int from public.passenger_requests where id = %L',
  pg_temp.k('r1'))) -> 'ok', '0'::jsonb, 'a member who did not invite reads no pin');
-- A block either way hides the pin from the inviting driver again (V-5); a closed invite ends its view.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-INV'), pg_temp.uid('U-DRV'));
select is(pg_temp.call('U-DRV', format('select count(*)::int from public.passenger_requests where id = %L',
  pg_temp.k('r1'))) -> 'ok', '0'::jsonb, 'a block by the passenger hides the pin from the inviting driver');
delete from public.blocks where blocker_id = pg_temp.uid('U-INV');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-INV'));
select is(pg_temp.call('U-DRV', format('select count(*)::int from public.passenger_requests where id = %L',
  pg_temp.k('r1'))) -> 'ok', '0'::jsonb, 'a block by the driver hides it too');
delete from public.blocks where blocker_id = pg_temp.uid('U-DRV');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '3 days'
where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.call('U-DRV', format('select count(*)::int from public.passenger_requests where id = %L',
  pg_temp.k('r1'))) -> 'ok', '0'::jsonb, 'a suspended driver reads no pin');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-DRV');
-- An invite whose passenger is not the pin's owner shows the driver nothing (the helper reads the owner's side).
update public.ride_requests set passenger_id = pg_temp.uid('U-UNR') where id = pg_temp.k('iv1');
select is(pg_temp.call('U-DRV', format('select count(*)::int from public.passenger_requests where id = %L',
  pg_temp.k('r1'))) -> 'ok', '0'::jsonb, 'an invite to someone other than the pin''s owner opens nothing');
update public.ride_requests set passenger_id = pg_temp.uid('U-INV') where id = pg_temp.k('iv1');
select pg_temp.mk_invite(pg_temp.k('iv2'), pg_temp.k('t1'), pg_temp.k('r2'));
select is(pg_temp.call('U-DRV', format('select count(*)::int from public.passenger_requests where id = %L',
  pg_temp.k('r2'))) -> 'ok', '1'::jsonb, 'a pending invite shows the pin (R2)');
-- (An accepted invite shows it too: the accept RPC, part 3b, proves that.)
update public.ride_requests set status = 'declined', decided_at = now() where id = pg_temp.k('iv2');
select is(pg_temp.call('U-DRV', format('select count(*)::int from public.passenger_requests where id = %L',
  pg_temp.k('r2'))) -> 'ok', '0'::jsonb, 'a declined invite no longer shows the pin');

-- ---------------------------------------------------------------------------------------------------------------
-- 03 PR-3: removing the pin cancels its pending invites; the closed ones stay as they are.
select pg_temp.mk_invite(pg_temp.k('iv3'), pg_temp.k('t1'), pg_temp.k('r2'));
select is(pg_temp.run('U-INV', format('select public.cancel_passenger_request(%L)', pg_temp.k('r1'))) ->> 'status',
  'cancelled', 'U-INV removes R1');
select is((select (status, closed_reason)::text from public.ride_requests where id = pg_temp.k('iv1')),
  '(cancelled,pin_cancelled)', 'IV1 is cancelled with it (pin_cancelled)');
select ok((select decided_at is not null from public.ride_requests where id = pg_temp.k('iv1')), 'and decided');
select is((select status::text from public.ride_requests where id = pg_temp.k('iv3')), 'pending',
  'an invite from another pin (R2) is untouched');
select is((select status::text from public.ride_requests where id = pg_temp.k('iv2')), 'declined',
  'and a closed one keeps its status');
select is(pg_temp.call('U-DRV', format('select count(*)::int from public.passenger_requests where id = %L',
  pg_temp.k('r1'))) -> 'ok', '0'::jsonb, 'the driver no longer reads R1');

-- 03 RQ-5: an invite past its expiry expires, and the driver is told (invite.expired), not the passenger.
select ok(private.job_expire_requests((select expires_at from public.ride_requests where id = pg_temp.k('iv3'))) >= 1,
  'the tick at the invite''s expiry closes it');
select is((select status::text from public.ride_requests where id = pg_temp.k('iv3')), 'expired', 'expired');
select is((select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid('U-DRV')
    and n.type = 'invite.expired' and n.dedupe_key = 'invite.expired:' || pg_temp.k('iv3')::text), 1,
  'invite.expired to the driver');
select is((select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid('U-PIN')
    and n.type in ('invite.expired', 'request.expired')), 0, 'nothing to the passenger');
-- A request still tells its passenger (B31): RQ1.
select is((select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid('U-REQ')
    and n.type = 'request.expired'), 1, 'RQ1, expired by the same tick, still tells its passenger');

-- The inline expiry path (a trip's lapse, a re-quote, an accept or decline past expiry) tells the same way.
insert into public.passenger_requests (id, passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, expires_at)
select 'a3200000-0000-4000-8000-0000000000d3', pg_temp.uid('U-ACC'), p.campus_id, p.direction, p.pin, 'Jal el Dib roundabout',
  p.time_kind, p.local_date, p.local_time, p.needed_at, p.expires_at
from public.passenger_requests as p where p.id = pg_temp.k('r2');
select pg_temp.mk_invite('a3100000-0000-4000-8000-0000000000e3', pg_temp.k('t1'), 'a3200000-0000-4000-8000-0000000000d3');
select private.expire_request('a3100000-0000-4000-8000-0000000000e3', now());
select is((select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid('U-DRV')
    and n.type = 'invite.expired' and n.dedupe_key = 'invite.expired:a3100000-0000-4000-8000-0000000000e3'), 1,
  'expire_request on an invite tells the driver (invite.expired)');
select is((select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid('U-ACC')
    and n.type in ('invite.expired', 'request.expired')), 0, 'and not the passenger');

-- ---------------------------------------------------------------------------------------------------------------
-- The table: an invite comes from a pin while it is pending (02 §6.4.3); its quote never reaches a member.
select throws_ok($$insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, pickup_label, expires_at)
    values ('invite', 'a2800000-0000-4000-8000-000000000001', (select user_id from tests.personas where code = 'U-UNR'),
      (select user_id from tests.personas where code = 'U-DRV'), 'x', now() + interval '1 hour')$$,
  '23514', null, 'a pending invite without a pin is refused (CHECK)');
select lives_ok($$update public.ride_requests set passenger_request_id = null
    where id = 'a3100000-0000-4000-8000-000000000002'$$, 'a closed invite (IV1, cancelled) may lose its pin (the pin''s 7-day deletion)');
select is(pg_temp.call('U-DRV', format('select to_jsonb(r.invite_quote_id) from public.ride_requests as r where r.id = %L',
  pg_temp.k('iv3'))) ->> 'state', '42501', 'invite_quote_id is not granted');
select ok(has_function_privilege('authenticated', 'private.rls_pin_inviter(uuid)', 'execute')
  and not has_function_privilege('anon', 'private.rls_pin_inviter(uuid)', 'execute'),
  'rls_pin_inviter: authenticated only (the policy calls it)');

select * from finish();
rollback;
