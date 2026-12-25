-- B101 part 2: fictitious pending ride requests, each with its insert quote, for the write-path load (pgbench) on the
-- LOCAL database only. Needs synthetic-trips.sql first. psql variable: requests (how many, at most one per trip).
-- Members are `Load Rider N` (`load-rider-N@load.test`); every request is on its own trip, so no two accepts meet.
-- The quote rows are made here, as the owner, because the real quote needs the routing service (OSRM), which the
-- local stack does not run: so the load measures the database's part of an accept, not the quote.
\set ON_ERROR_STOP on
begin;
do $guard$
begin
  if lower(btrim(coalesce(current_setting('app.env', true), ''))) not in ('', 'local', 'ci') then
    raise exception 'synthetic data refused: app.env is %, this is a local-stack tool', current_setting('app.env', true);
  end if;
  if (select count(*) from public.profiles where is_demo) <> 40 then
    raise exception 'synthetic data refused: this is not the 40-member demo database (run demo:reset --target local first)';
  end if;
  if not exists (select 1 from auth.users where email like 'load-%@load.test') then
    raise exception 'synthetic requests refused: load synthetic-trips.sql first';
  end if;
  if exists (select 1 from auth.users where email like 'load-rider-%@load.test') then
    raise exception 'synthetic requests refused: they are already loaded';
  end if;
end
$guard$;

insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', ('10ad1000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  'authenticated', 'authenticated', 'load-rider-' || n || '@load.test', now(), '{}', '{}', now(), now(), '', '', '', ''
from generate_series(1, :requests) as n;
insert into public.profiles (id, first_name, last_name, badge, is_demo)
select ('10ad1000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Load', 'Rider ' || n, 'student', false
from generate_series(1, :requests) as n;
insert into public.profile_private (user_id, account_status, badge_source, onboarded_at)
select ('10ad1000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'active', 'idp_role', now() - interval '25 days'
from generate_series(1, :requests) as n;
insert into public.attestations (user_id, kind, text_version)
select ('10ad1000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'age_18_plus', 'age_18_plus@v1'
from generate_series(1, :requests) as n;
insert into public.consents (user_id, purpose, action, text_version)
select ('10ad1000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, p.purpose::public.consent_purpose,
  'grant'::public.consent_action, p.version
from generate_series(1, :requests) as n
cross join (values ('charter', 'charter@v1'), ('privacy_notice', 'privacy@v1')) as p (purpose, version);

-- The work list: request n on the n-th synthetic trip that has a seat and an hour of lead.
create table public.load_work (n integer primary key, request_id uuid not null, quote_id uuid not null,
  trip_id uuid not null, driver_id uuid not null, passenger_id uuid not null);
insert into public.load_work
select row_number() over (order by t.departure_at, t.id), gen_random_uuid(), gen_random_uuid(), t.id, t.driver_id,
  ('10ad1000-0000-4000-8000-' || lpad((row_number() over (order by t.departure_at, t.id))::text, 12, '0'))::uuid
from public.trips as t join auth.users as u on u.id = t.driver_id and u.email like 'load-%@load.test'
where t.status = 'scheduled' and t.direction = 'to_campus' and t.seats_booked < t.seats_total
  and t.departure_at > now() + interval '1 hour'
limit :requests;
create sequence public.load_work_seq;
-- No grant to a client role: pgbench reads both as the owner, before it switches role. RLS stays on, with no policy.
alter table public.load_work enable row level security;

insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, expires_at)
select w.request_id, 'request', t.id, w.passenger_id, t.driver_id, extensions.st_point(35.6176, 33.9708, 4326)::extensions.geography,
  'Load pickup', t.departure_at - interval '15 minutes'
from public.load_work as w join public.trips as t on t.id = w.trip_id;

insert into private.route_quotes (id, trip_id, route_version, mode, subject_request_id, requested_by, inputs_hash, stops,
  route_line, distance_m, duration_s, detour_m, detour_s, campus_eta_at, provider, expires_at)
select w.quote_id, t.id, t.route_version, 'insert', w.request_id, t.driver_id, repeat('7', 64),
  jsonb_build_array(
    jsonb_build_object('seq', 0, 'kind', 'origin', 'stop_id', o.id, 'point',
      jsonb_build_array(extensions.st_x(o.point::extensions.geometry), extensions.st_y(o.point::extensions.geometry)),
      'label', o.label, 'eta_at', t.departure_at),
    jsonb_build_object('seq', 1, 'kind', 'pickup', 'point', '[35.6176, 33.9708]'::jsonb, 'label', 'Load pickup',
      'eta_at', t.departure_at + interval '4 minutes', 'leg_distance_m', 1500, 'leg_duration_s', 240),
    jsonb_build_object('seq', 2, 'kind', 'destination', 'stop_id', d.id, 'point',
      jsonb_build_array(extensions.st_x(d.point::extensions.geometry), extensions.st_y(d.point::extensions.geometry)),
      'label', d.label, 'eta_at', t.departure_at + interval '24 minutes', 'leg_distance_m', 16000,
      'leg_duration_s', 1200)),
  extensions.st_makeline(o.point::extensions.geometry, d.point::extensions.geometry)::extensions.geography,
  17500, 1440, 900, 180, t.departure_at + interval '24 minutes', 'osrm', now() + interval '2 hours'
from public.load_work as w
join public.trips as t on t.id = w.trip_id
join public.trip_stops as o on o.trip_id = t.id and o.kind = 'origin'
join public.trip_stops as d on d.trip_id = t.id and d.kind = 'destination';
commit;
