-- B43 (08 §20.4, §20.7): a route quote made for a driver holds the passenger's exact point (the request's pickup, the pin, a booked
-- stop), and svc.delete_account removed only the member's own quotes. A completed deletion now takes those quotes too; a quote that
-- never held the member's point stays. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(14);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- The quotes whose stops hold the point [lng, lat].
create function pg_temp.holding(p_point text) returns bigint
language sql as $$
  select count(*) from private.route_quotes as q
  where q.stops @> jsonb_build_array(jsonb_build_object('point', p_point::jsonb))
$$;
create function pg_temp.quote(p_id uuid) returns bigint
language sql as $$ select count(*) from private.route_quotes as q where q.id = p_id $$;
-- A quote of U-DRV's on T1, as the store writes it: origin, one stop at p_point, the campus end.
create function pg_temp.add_quote(p_id uuid, p_mode text, p_point text, p_pin uuid default null,
  p_by uuid default null) returns void
language sql as $$
  insert into private.route_quotes (id, trip_id, route_version, mode, subject_passenger_request_id, requested_by, inputs_hash,
    stops, route_line, distance_m, duration_s, detour_m, detour_s, provider, expires_at)
  select p_id, t.id, t.route_version, p_mode, p_pin, coalesce(p_by, t.driver_id), repeat('2', 64),
    jsonb_build_array(jsonb_build_object('seq', 0, 'kind', 'origin', 'point', '[35.6267, 33.9817]'::jsonb),
      jsonb_build_object('seq', 1, 'kind', 'pickup', 'point', p_point::jsonb),
      jsonb_build_object('seq', 2, 'kind', 'destination', 'point', '[35.5100, 33.8800]'::jsonb)),
    extensions.st_geomfromtext('LINESTRING(35.6267 33.9817, 35.51 33.88)', 4326)::extensions.geography,
    1000, 100, 0, 0, 'osrm', now() + interval '10 minutes'
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
$$;
create function pg_temp.remove(p_code text) returns text
language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.profile_private set deletion_requested_at = now() - interval '5 days' where user_id = pg_temp.uid(p_code);
  set local session_replication_role = origin;
  return svc.delete_account(pg_temp.uid(p_code), now() + interval '11 days') ->> 'user_id';
end;
$$;

-- A profile deleted outside svc.delete_account, its ride request (closed: a pending one refuses the delete) still there: the quotes left naming the request, counted
-- inside a block that undoes the delete.
create function pg_temp.left_after_profile_delete(p_code text, p_request uuid) returns bigint
language plpgsql as $$
declare
  v_left bigint;
begin
  begin
    update public.ride_requests set status = 'expired' where id = p_request;
    delete from public.profiles where id = pg_temp.uid(p_code);
    select count(*) into v_left from private.route_quotes as q where q.subject_request_id = p_request;
    raise exception 'undo';
  exception when raise_exception then
    null;
  end;
  return v_left;
end;
$$;
select ok((select count(*) from private.route_quotes as q where q.subject_request_id = 'a3100000-0000-4000-8000-000000000001') > 0,
  'before: a quote names the requester''s ride request');
select is(pg_temp.left_after_profile_delete('U-REQ', 'a3100000-0000-4000-8000-000000000001'), 0::bigint,
  'a bare profile delete takes the quotes naming the member''s request');

-- U-REQ: RQ1's insert quote Q1 (fixtures) holds the pickup of a request that the deletion removes.
select pg_temp.add_quote('a1500000-0000-4000-8000-0000000000e1', 'edit', '[35.6106, 33.9532]');
select ok(pg_temp.holding('[35.6176, 33.9708]') > 0, 'before: the driver''s insert quote holds the requester''s pickup');
select is(pg_temp.remove('U-REQ'), pg_temp.uid('U-REQ')::text, 'the requester is deleted');
select is(pg_temp.holding('[35.6176, 33.9708]'), 0::bigint, 'no quote holds the requester''s pickup');
select is(pg_temp.quote('a1500000-0000-4000-8000-000000000001') + pg_temp.quote('a1500000-0000-4000-8000-0000000000e1'),
  2::bigint, 'the driver''s publish quote and a quote without the requester''s point stay');

-- U-PIN: an invite quote holds the pin.
select pg_temp.add_quote('a1500000-0000-4000-8000-0000000000e2', 'invite', '[35.5951, 33.9235]',
  'a3200000-0000-4000-8000-000000000002');
select ok(pg_temp.holding('[35.5951, 33.9235]') > 0, 'before: an invite quote holds the pin');
select is(pg_temp.remove('U-PIN'), pg_temp.uid('U-PIN')::text, 'the pin''s owner is deleted');
select is(pg_temp.holding('[35.5951, 33.9235]'), 0::bigint, 'no quote holds the pin');

-- U-ACC: a booked stop is in every later quote of the trip (here E1, an edit quote that names nobody).
select ok(pg_temp.holding('[35.6106, 33.9532]') > 0, 'before: a quote naming no request holds the booked passenger''s point');
select is(pg_temp.remove('U-ACC'), pg_temp.uid('U-ACC')::text, 'the booked passenger is deleted');
select is(pg_temp.holding('[35.6106, 33.9532]'), 0::bigint, 'no quote holds the booked passenger''s point');

-- U-DRV has an open report, so the deletion keeps a code of the identity, under a key.
select vault.create_secret('fictitious-test-key-b43q', 'ban_hash_key', 'B43 pgTAP only; rolled back');
-- U-DRV: an invite quote the passenger asked (begin_invite_quote) holds the driver's origin, their home point.
select pg_temp.add_quote('a1500000-0000-4000-8000-0000000000e3', 'invite', '[35.6078, 33.9468]',
  'a3200000-0000-4000-8000-000000000001', pg_temp.uid('U-INV'));
select is(pg_temp.remove('U-DRV'), pg_temp.uid('U-DRV')::text, 'the driver is deleted');
select is(pg_temp.quote('a1500000-0000-4000-8000-0000000000e3'), 0::bigint,
  'no quote a passenger asked keeps the deleted driver''s origin');

select * from finish();
rollback;
