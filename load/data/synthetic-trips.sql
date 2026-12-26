-- B101 part 2: fictitious bulk data for query-plan checks on the LOCAL database only (design 01 §15.1: about 1,200
-- car trips a day). Run it by hand against the local database container only (docs/runbooks/load-test.md).
-- psql variables: drivers (how many fictitious drivers), days (how many days ahead each drives one trip).
-- Members are `Load Driver N` with `load-N@load.test` addresses and no sign-in; trips copy the geometry, stops and
-- campus of the 11 scheduled trips the demo seed makes, moved to the morning peak (06:30 to 07:45, Beirut).
-- Refuses a database that is not the demo-seeded local one, and one already holding synthetic members.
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
  if (select count(*) from public.trips where status = 'scheduled' and driver_id is not null
      and id::text like any (array['d2300000%', 'a2800000%'])) < 11 then
    raise exception 'synthetic data refused: fewer than 11 scheduled demo trips to copy (run demo:reset --target local first)';
  end if;
  if exists (select 1 from auth.users where email like '%@load.test') then
    raise exception 'synthetic data refused: it is already loaded';
  end if;
end
$guard$;

insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', ('10ad0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  'authenticated', 'authenticated', 'load-' || n || '@load.test', now(), '{}', '{}', now(), now(), '', '', '', ''
from generate_series(1, :drivers) as n;

insert into public.profiles (id, first_name, last_name, badge, is_demo, home_campus_id, verified_at)
select ('10ad0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Load', 'Driver ' || n, 'student', false,
  (select id from public.campuses where code = 'CST'), now() - interval '20 days'
from generate_series(1, :drivers) as n;

insert into public.profile_private (user_id, account_status, badge_source, onboarded_at)
select ('10ad0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'active', 'idp_role', now() - interval '25 days'
from generate_series(1, :drivers) as n;

insert into public.attestations (user_id, kind, text_version, attested_at, valid_until)
select ('10ad0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, k.kind::public.attestation_kind, k.version,
  now() - interval '25 days', k.valid_until
from generate_series(1, :drivers) as n
cross join (values ('age_18_plus', 'age_18_plus@v1', null::timestamptz),
  ('driver_licence_insurance', 'driver_licence_insurance@v1', now() + interval '300 days')) as k (kind, version, valid_until);

insert into public.consents (user_id, purpose, action, text_version, created_at)
select ('10ad0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, p.purpose::public.consent_purpose,
  'grant'::public.consent_action, p.version, now() - interval '25 days'
from generate_series(1, :drivers) as n
cross join (values ('charter', 'charter@v1'), ('privacy_notice', 'privacy@v1')) as p (purpose, version);

-- One trip per driver and day, from template (n mod 11), at 06:30 plus a spread of up to 75 minutes. Each copy is
-- moved by up to 0.02 degrees (about 2 km) each way, so the routes and pins do not all coincide.
create temporary table synthetic_plan on commit drop as
select ('10ad0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid as driver_id, d as day_no, n,
  ((((now() at time zone 'Asia/Beirut')::date + d) + time '06:30' + ((n * 7 + d * 3) % 76) * interval '1 minute')
    at time zone 'Asia/Beirut') as departure_at,
  gen_random_uuid() as trip_id,
  (((n * 37 + d * 11) % 41) - 20) / 1000.0 as dx, (((n * 53 + d * 7) % 41) - 20) / 1000.0 as dy,
  (select t.id from (select id, row_number() over (order by id) - 1 as k
    from public.trips where status = 'scheduled' and driver_id is not null and id::text like any (array['d2300000%', 'a2800000%'])) as t
    where t.k = n % 11) as template_id
from generate_series(1, :drivers) as n cross join generate_series(1, :days) as d;

insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, status, route_line, route_distance_m,
  route_duration_s, base_distance_m, base_duration_s, route_status, osrm_dataset_version, payment_mode)
select p.trip_id, (p.departure_at at time zone 'Asia/Beirut')::date, p.driver_id, t.campus_id, t.direction, extensions.st_translate(t.home_pin::extensions.geometry, p.dx, p.dy)::extensions.geography,
  t.home_label, p.departure_at, t.latest_arrival_at + (p.departure_at - t.departure_at),
  t.planned_arrival_at + (p.departure_at - t.departure_at), t.window_end_at + (p.departure_at - t.departure_at),
  t.seats_total, 0, 'scheduled',
  extensions.st_translate(t.route_line::extensions.geometry, p.dx, p.dy)::extensions.geography, t.route_distance_m, t.route_duration_s, t.base_distance_m,
  t.base_duration_s, t.route_status, t.osrm_dataset_version, t.payment_mode
from synthetic_plan as p join public.trips as t on t.id = p.template_id;

insert into public.trip_stops (trip_id, seq, kind, point, label, planned_eta_at, leg_distance_m, leg_duration_s, status)
select p.trip_id, s.seq, s.kind,
  extensions.st_translate(s.point::extensions.geometry, p.dx, p.dy)::extensions.geography, s.label, s.planned_eta_at + (p.departure_at - t.departure_at),
  s.leg_distance_m, s.leg_duration_s, s.status
from synthetic_plan as p
join public.trips as t on t.id = p.template_id
join public.trip_stops as s on s.trip_id = t.id and s.kind in ('origin', 'destination');

commit;
analyze;
