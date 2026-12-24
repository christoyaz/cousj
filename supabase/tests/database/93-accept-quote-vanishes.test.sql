-- B43 (03 §1.3, §3.7): a route quote can vanish between accept_ride_request's check and private.apply_insertion_quote's
-- read of it (an account deletion clears quotes). The accept then ends with the check's own refusal, saves nothing and
-- puts no coordinate in the error. The vanish is made by a trigger on bookings: the booking is written between the two.
-- Fictitious people and public corners only; everything rolls back.
-- covers: public.accept_ride_request
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(7);
set local search_path = "$user", public, extensions;

-- Runs p_sql as a persona and returns {ok} or {state, message, detail, hint}; p_keep false rolls it back.
create function pg_temp.call(p_code text, p_sql text, p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
  v_hint text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    v := jsonb_build_object('ok', v);
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail,
        v_hint = pg_exception_hint;
      v := jsonb_build_object('state', v_state, 'message', v_message, 'detail', v_detail, 'hint', v_hint);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- Everything an accept writes about T1.
create function pg_temp.saved() returns jsonb
language sql as $$
  select jsonb_build_object(
    'trip', (select to_jsonb(t) from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
    'stops', (select jsonb_agg(to_jsonb(s) order by s.id) from public.trip_stops as s
      where s.trip_id = 'a2800000-0000-4000-8000-000000000001'),
    'bookings', (select jsonb_agg(to_jsonb(b) order by b.id) from public.bookings as b),
    'requests', (select jsonb_agg(to_jsonb(r) order by r.id) from public.ride_requests as r))
$$;

create function pg_temp.vanish() returns trigger
language plpgsql as $$
begin
  delete from private.route_quotes as q where q.trip_id = new.trip_id;
  return new;
end;
$$;

-- IA: U-DRV's invite to U-PIN on T1, kept, and U-PIN's own fresh quote for it (QI2's stops).
create temp table k (name text primary key, v uuid) on commit drop;
grant all on k to public;
insert into k select 'ia', (pg_temp.call('U-DRV', $q$select public.create_invite('a2800000-0000-4000-8000-000000000001',
  'a3200000-0000-4000-8000-000000000002', null, 'a1500000-0000-4000-8000-000000000003', false)$q$, true)
  #>> '{ok,request_id}')::uuid;
insert into private.route_quotes
select (jsonb_populate_record(q, jsonb_build_object('id', 'a1500000-0000-4000-8000-0000000000f1',
  'requested_by', (select p.user_id from tests.personas as p where p.code = 'U-PIN')))).*
from private.route_quotes as q where q.id = 'a1500000-0000-4000-8000-000000000003';
select ok((select v from k where name = 'ia') is not null, 'IA is a pending invite');

create temp table before (v jsonb) on commit drop;
insert into before select pg_temp.saved();
create trigger zz_vanish after insert on public.bookings for each row execute function pg_temp.vanish();

create temp table res (name text primary key, v jsonb) on commit drop;
insert into res select 'request', pg_temp.call('U-DRV', $q$select public.accept_ride_request(
  'a3100000-0000-4000-8000-000000000001', 'a1500000-0000-4000-8000-000000000002')$q$, true);
insert into res select 'invite', pg_temp.call('U-PIN', format($q$select public.accept_ride_request(%L,
  'a1500000-0000-4000-8000-0000000000f1')$q$, (select v from k where name = 'ia')), true);

select is((select v - 'detail' from res where name = n.name),
  '{"state": "PT400", "message": "invalid_input", "hint": "errors.invalid_input"}'::jsonb,
  n.name || ': a vanished quote is refused as invalid input')
from (values ('request'), ('invite')) as n (name);
select is((select v ->> 'detail' from res where name = n.name),
  json_build_object('field', 'p_route_quote_id', 'rule', 'quote_unknown')::text,
  n.name || ': the detail is the check''s quote_unknown and nothing else (no coordinates)')
from (values ('request'), ('invite')) as n (name);
select is(pg_temp.saved(), (select v from before), 'neither accept saved anything');
select is((select count(*) from private.route_quotes as q where q.id in ('a1500000-0000-4000-8000-000000000002',
  'a1500000-0000-4000-8000-0000000000f1')), 2::bigint, 'the stubbed deletes rolled back with the refused calls');

select * from finish();
rollback;
