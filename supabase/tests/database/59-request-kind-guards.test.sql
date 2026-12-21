-- B32 part 3a, part A (design 02 §6.4.3; 03 §4.5, §4.9; 05 M26, §4.4; 08 §14): an invite is a ride_requests row of
-- kind 'invite' written by the driver. Three places read or count pending rows and must take requests only:
-- get_trip's pending_requests_count for the driver, create_report's request note, create_ride_request's cap.
-- The invite is inserted directly (part B adds create_invite and the pin link). Fictitious people only; rolled back.
-- covers: public.get_trip, public.create_report, public.create_ride_request
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(6);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs a statement as a persona: {"ok": result}, or {state, message, detail}. Rolled back when p_keep is false.
create function pg_temp.call(p_code text, p_sql text, p_keep boolean default false) returns jsonb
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
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
    end if;
    v := jsonb_build_object('ok', v);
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

-- T1 has RQ1, U-REQ's pending request. Add U-DRV's pending invite to U-INV on T1, with the driver's own note.
select is(pg_temp.call('U-DRV', 'select public.get_trip(''a2800000-0000-4000-8000-000000000001'')') #>> '{ok,pending_requests_count}',
  '1', 'control: the driver counts RQ1, its one pending request');
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_label, note,
  status, expires_at)
select 'invite', t.id, pg_temp.uid('U-INV'), t.driver_id, 'occurrence', 'a3200000-0000-4000-8000-000000000001', 'Kaslik',
  'Driver invite note', 'pending',
  t.departure_at - interval '15 minutes'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.call('U-DRV', 'select public.get_trip(''a2800000-0000-4000-8000-000000000001'')') #>> '{ok,pending_requests_count}',
  '1', 'a pending invite of its own is not a request to answer: the count stays 1 (05 M26)');

-- create_report: the driver reports the invited member; the invite's note is the driver's own, never the member's.
create temp table rep as select pg_temp.call('U-DRV', format($q$select public.create_report('member', %L, 'other',
  'profile', null, false, null)$q$, pg_temp.uid('U-INV')::text), true) as v;
grant all on rep to public;
select ok((select exists (select 1 from public.reports as x where x.id = (rep.v #>> '{ok,report_id}')::uuid
    and x.evidence ? 'request_note') from rep), 'the driver''s report about the invited member is filed, with a request_note key');
select is((select x.evidence -> 'request_note' from rep join public.reports as x on x.id = (rep.v #>> '{ok,report_id}')::uuid),
  'null'::jsonb, 'and the key is null: the driver''s invite note is not the member''s request note');

-- create_ride_request: an invite the passenger received is not one of its own pending requests (cap = 1 here).
update public.app_settings set value = '1' where key = 'request.max_pending_per_passenger';
select is(pg_temp.call('U-INV', format($q$select public.create_ride_request(%L, 33.9708, 35.6176, 'Jounieh highway exit',
  null)$q$, 'a2800000-0000-4000-8000-000000000002')) #>> '{detail,limit}', null,
  'U-INV holding a received invite and no request of its own: not refused by the pending-request cap');
select ok(pg_temp.call('U-INV', format($q$select public.create_ride_request(%L, 33.9708, 35.6176, 'Jounieh highway exit',
  null)$q$, 'a2800000-0000-4000-8000-000000000002')) ? 'ok', 'it is accepted (the call itself succeeds)');

select * from finish();
rollback;
