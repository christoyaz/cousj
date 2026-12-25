-- B32 part 3b (design 03 §3.4 RQ-3, RQ-4, RQ-5, §3.20, §4.5; 02 §6.4.3; 08 §9.2): the passenger declines an invite,
-- the driver withdraws it. The pin stays open; an expired invite is expired, not declined or withdrawn.
-- Fictitious people and public corners only; everything rolls back.
-- covers: public.decline_ride_request, public.withdraw_ride_request
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(23);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs p_sql as a persona, then (as the owner) the probe query, whose single jsonb value is returned with the
-- result: {"ok": result, "probe": …} or {state, message, detail}. Rolled back unless p_keep.
create function pg_temp.call(p_code text, p_sql text, p_probe text default 'select null::jsonb',
  p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    execute p_probe into v_probe;
    v := jsonb_build_object('ok', v, 'probe', v_probe);
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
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

-- The outcome in one word: the returned status or outcome, or the error's code.
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then coalesce(p #>> '{ok,status}', p #>> '{ok,outcome}') else p ->> 'message' end
$$;

create temp table k (name text primary key, v uuid) on commit drop;
grant all on k to public;
insert into k values ('t1', 'a2800000-0000-4000-8000-000000000001'), ('t2', 'a2800000-0000-4000-8000-000000000002'),
  ('r2', 'a3200000-0000-4000-8000-000000000002'), ('qi2', 'a1500000-0000-4000-8000-000000000003');
create function pg_temp.k(p text) returns uuid language sql stable as $$ select v from k where name = p $$;

-- IA: U-DRV's invite to U-PIN on T1 from R2, made by create_invite on QI2 (90 s of detour, the promise kept), kept.
create temp table res (v jsonb) on commit drop;
insert into res select pg_temp.call('U-DRV', format('select public.create_invite(%L, %L, null, %L, false)',
  pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qi2')), 'select null::jsonb', true);
insert into k select 'ia', (v #>> '{ok,request_id}')::uuid from res;
select ok(pg_temp.k('ia') is not null, 'IA is U-DRV''s pending invite to U-PIN on T1');

create function pg_temp.decline(p_code text, p_key uuid default null, p_probe text default 'select null::jsonb')
  returns jsonb language sql as $$
  select pg_temp.call(p_code, format('select public.decline_ride_request(%L, %L)', pg_temp.k('ia'), p_key), p_probe)
$$;
create function pg_temp.withdraw(p_code text, p_key uuid default null, p_probe text default 'select null::jsonb')
  returns jsonb language sql as $$
  select pg_temp.call(p_code, format('select public.withdraw_ride_request(%L, %L)', pg_temp.k('ia'), p_key), p_probe)
$$;
-- IA's status, its reason, and how many notifications of a type each member got.
create function pg_temp.st(p_types text[] default array[]::text[]) returns jsonb
language sql as $$
  select jsonb_build_object('s', r.status || coalesce('/' || r.closed_reason, ''),
    'drv', (select jsonb_agg(n.type order by n.type) from public.notifications as n
            where n.user_id = r.driver_id and n.type = any (p_types)),
    'pax', (select jsonb_agg(n.type order by n.type) from public.notifications as n
            where n.user_id = r.passenger_id and n.type = any (p_types)))
  from public.ride_requests as r where r.id = pg_temp.k('ia')
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- A decline (RQ-3) and a withdrawal (RQ-4) on the pending IA.

select is(pg_temp.out(pg_temp.decline('U-DRV')), 'not_found', 'the driver cannot decline its own invite');
select is(pg_temp.out(pg_temp.decline('U-INV')), 'not_found', 'nor can another member');
select is(pg_temp.decline('U-PIN', null, 'select pg_temp.st(array[''invite.declined''])') #>> '{probe}',
  '{"s": "declined", "drv": ["invite.declined"], "pax": null}', 'the passenger declines: declined, the driver is told');
select is(pg_temp.out(pg_temp.decline('U-PIN')), 'declined', 'the outcome is declined');
select is((select p.status::text from public.passenger_requests as p where p.id = pg_temp.k('r2')), 'open',
  'a decline leaves the pin open for other drivers');
update public.ride_requests set expires_at = now() - interval '1 minute' where id = pg_temp.k('ia');
select is(pg_temp.decline('U-PIN', null, 'select pg_temp.st(array[''invite.expired'', ''invite.declined''])') #>> '{probe}',
  '{"s": "expired/expiry", "drv": ["invite.expired"], "pax": null}', 'past its expiry: expired and the driver told, not a decline');
update public.ride_requests set expires_at = now() + interval '1 hour' where id = pg_temp.k('ia');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day' where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.decline('U-PIN', null, 'select pg_temp.st()') #>> '{probe,s}', 'cancelled/party_inactive',
  'the driver no longer active: cancelled, nobody told');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-DRV');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-PIN'));
select is(pg_temp.out(pg_temp.decline('U-PIN')), 'not_found', 'a block either way: not_found');
delete from public.blocks where blocker_id = pg_temp.uid('U-DRV');

select is(pg_temp.out(pg_temp.withdraw('U-PIN')), 'not_found', 'the passenger cannot withdraw an invite');
select is(pg_temp.out(pg_temp.withdraw('U-INV')), 'not_found', 'nor can another member');
select is(pg_temp.withdraw('U-DRV', null, 'select pg_temp.st(array[''request.withdrawn''])') #>> '{probe}',
  '{"s": "withdrawn", "drv": null, "pax": ["request.withdrawn"]}', 'the driver withdraws: withdrawn, the passenger is told in-app');
select is(pg_temp.out(pg_temp.withdraw('U-DRV')), 'withdrawn', 'the outcome is withdrawn');
-- 03 §3.20: the passenger's request.withdrawn says it is an invite (ctx kind), so the inbox can title it "Invite
-- withdrawn"; the request, the trip, the campus and the direction stay in the ctx as for a seat request.
select is(pg_temp.withdraw('U-DRV', null, $q$select n.ctx - 'campus_id' from public.notifications as n
    where n.user_id = pg_temp.uid('U-PIN') and n.type = 'request.withdrawn'$q$) #> '{probe}',
  (select jsonb_build_object('kind', 'invite', 'request_id', r.id, 'trip_id', r.trip_id, 'direction', t.direction,
    'departure_at', to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
     from public.ride_requests as r join public.trips as t on t.id = r.trip_id where r.id = pg_temp.k('ia')),
  'the withdrawn invite''s notice carries kind invite, with the request, the trip and the direction');
select is((select p.status::text from public.passenger_requests as p where p.id = pg_temp.k('r2')), 'open',
  'a withdrawal leaves the pin open');
update public.ride_requests set expires_at = now() - interval '1 minute' where id = pg_temp.k('ia');
select is(pg_temp.withdraw('U-DRV', null, 'select pg_temp.st(array[''invite.expired'', ''request.withdrawn''])') #>> '{probe}',
  '{"s": "expired/expiry", "drv": null, "pax": null}', 'past its expiry: expired, not withdrawn, nobody told (the caller is the driver)');
update public.ride_requests set expires_at = now() + interval '1 hour' where id = pg_temp.k('ia');
-- A real decline, kept (not a hand-made status), so the decided invite and the cool-down below start from the call.
select is(pg_temp.out(pg_temp.call('U-PIN', format('select public.decline_ride_request(%L)', pg_temp.k('ia')),
  'select null::jsonb', true)), 'declined', 'U-PIN declines IA for real');
select is(pg_temp.withdraw('U-DRV') ->> 'message', 'invalid_state', 'a decided invite cannot be withdrawn');
select is(pg_temp.decline('U-PIN') ->> 'message', 'invalid_state', 'nor declined again');

-- ---------------------------------------------------------------------------------------------------------------
-- 08 §9.2, AC-04: a decline keeps the pair apart, so the passenger's own seat request to that driver is refused too.

create function pg_temp.ask(p_code text) returns jsonb
language sql as $$
  select pg_temp.call(p_code, format($q$select public.create_ride_request(%L, 33.9708, 35.6176, 'Jounieh highway exit',
    null)$q$, pg_temp.k('t1')))
$$;
-- IA was declined for real above (decided_at is the call's own), so the cool-down runs from it.
select is(pg_temp.ask('U-PIN') #>> '{detail,limit}', 'request.decline_cooldown_days',
  'right after a decline: the passenger''s request to that driver is refused by the cool-down');
select is(pg_temp.out(pg_temp.ask('U-PIN')), 'rate_limited', 'as rate_limited');
select ok((pg_temp.ask('U-PIN') #>> '{detail,retry_after_s}')::integer between 6 * 86400 and 7 * 86400,
  'with the seconds left of the 7 days');
update public.ride_requests set decided_at = now() - interval '8 days' where id = pg_temp.k('ia');
select ok(pg_temp.ask('U-PIN') ? 'ok', 'a week after the decline: the request goes through');

select * from finish();
rollback;
