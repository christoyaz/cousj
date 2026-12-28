-- The persona fixtures (design 08 §7.1, 02 §12.1, 09 §4.3; B10): fixed ids, fictitious people only. Each
-- persona is the one of packages/test-fixtures/personas.json with the same code (tools/security/personas.test.ts
-- is the drift test); its account id is its Keycloak `sub`. A generated test file (security/rls-gen.ts) sets
-- cousj_fixtures and includes this file inside its own transaction, so everything here rolls back with it.
-- The rows exist for the tables of B03, B09, B11a, B11b, B13a, B28, B31, B33, B35, B39 and B43; each later step adds its fixture rows of 02 §12.1
-- (V1, C1 …) with its tables. MA1, MA2 and U-BAN's banned_subjects row came with those tables (B40 part 1a).
--
-- pg_prove runs every .sql file under supabase/tests, this one too: run on its own, it loads nothing and
-- checks that no fixture persists.
\if :{?cousj_fixtures}
\ir helpers.sql

-- The idp suite signs the same fictitious personas in on the local database (B09): their live accounts are
-- removed first, inside this rolled-back transaction.
delete from auth.users;

-- code, username, first name, last name, badge, e-mail, account id (= sub), oid, tid, state, SSO session,
-- stale SSO session (08 §5.9). anon and svc have no account.
insert into tests.personas (code, username, first_name, last_name, badge, email, user_id, oid, tid, state,
  session_id, stale_session_id) values
  ('anon', null, null, null, null, null, null, null, null, null, null, null),
  ('U-DRV', 'karim.haddad', 'Karim', 'Haddad', 'student', 'karim.haddad@net.demo.usj.test', '5b000000-0000-4000-8000-000000000001', '0d000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'active', '5e550000-0000-4000-8000-000000000001', null),
  ('U-ACC', 'maya.khoury', 'Maya', 'Khoury', 'student', 'maya.khoury@net.demo.usj.test', '5b000000-0000-4000-8000-000000000002', '0d000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'active', '5e550000-0000-4000-8000-000000000002', null),
  ('U-REQ', 'jad.tannous', 'Jad', 'Tannous', 'student', 'jad.tannous@net.demo.usj.test', '5b000000-0000-4000-8000-000000000003', '0d000000-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'active', '5e550000-0000-4000-8000-000000000003', null),
  ('U-INV', 'rana.nassar', 'Rana', 'Nassar', 'student', 'rana.nassar@net.demo.usj.test', '5b000000-0000-4000-8000-000000000004', '0d000000-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111', 'active', '5e550000-0000-4000-8000-000000000004', null),
  ('U-PIN', 'nour.salameh', 'Nour', 'Salameh', 'psg', 'nour.salameh@demo.usj.test', '5b000000-0000-4000-8000-000000000005', '0d000000-0000-4000-8000-000000000005', '11111111-1111-4111-8111-111111111111', 'active', '5e550000-0000-4000-8000-000000000005', null),
  ('U-UNR', 'elie.karam', 'Elie', 'Karam', 'student', 'elie.karam@net.demo.usj.test', '5b000000-0000-4000-8000-000000000006', '0d000000-0000-4000-8000-000000000006', '11111111-1111-4111-8111-111111111111', 'active', '5e550000-0000-4000-8000-000000000006', null),
  ('U-BLK', 'ziad.hayek', 'Ziad', 'Hayek', 'student', 'ziad.hayek@net.demo.usj.test', '5b000000-0000-4000-8000-000000000007', '0d000000-0000-4000-8000-000000000007', '11111111-1111-4111-8111-111111111111', 'active', '5e550000-0000-4000-8000-000000000007', null),
  ('U-SUS', 'tarek.daher', 'Tarek', 'Daher', 'student', 'tarek.daher@net.demo.usj.test', '5b000000-0000-4000-8000-000000000008', '0d000000-0000-4000-8000-000000000008', '11111111-1111-4111-8111-111111111111', 'suspended', '5e550000-0000-4000-8000-000000000008', null),
  ('U-PAST', 'lea.azar', 'Léa', 'Azar', 'student', 'lea.azar@net.demo.usj.test', '5b000000-0000-4000-8000-000000000009', '0d000000-0000-4000-8000-000000000009', '11111111-1111-4111-8111-111111111111', 'active', '5e550000-0000-4000-8000-000000000009', null),
  ('U-CXL', 'hadi.maalouf', 'Hadi', 'Maalouf', 'teacher', 'hadi.maalouf@demo.usj.test', '5b000000-0000-4000-8000-000000000010', '0d000000-0000-4000-8000-000000000010', '11111111-1111-4111-8111-111111111111', 'active', '5e550000-0000-4000-8000-000000000010', null),
  ('U-NEW', 'yara.rizk', 'Yara', 'Rizk', 'student', 'yara.rizk@net.demo.usj.test', '5b000000-0000-4000-8000-000000000011', '0d000000-0000-4000-8000-000000000011', '11111111-1111-4111-8111-111111111111', 'not_onboarded', '5e550000-0000-4000-8000-000000000011', null),
  ('U-BAN', 'omar.zein', 'Omar', 'Zein', 'psg', 'omar.zein@demo.usj.test', '5b000000-0000-4000-8000-000000000012', '0d000000-0000-4000-8000-000000000012', '11111111-1111-4111-8111-111111111111', 'banned', '5e550000-0000-4000-8000-000000000012', null),
  ('MOD', 'lina.fares', 'Lina', 'Fares', 'teacher', 'lina.fares@demo.usj.test', '5b000000-0000-4000-8000-000000000013', '0d000000-0000-4000-8000-000000000013', '11111111-1111-4111-8111-111111111111', 'active', '5e550000-0000-4000-8000-000000000013', null),
  ('ADM', 'joseph.chahine', 'Joseph', 'Chahine', 'psg', 'joseph.chahine@demo.usj.test', '5b000000-0000-4000-8000-000000000014', '0d000000-0000-4000-8000-000000000014', '11111111-1111-4111-8111-111111111111', 'active', '5e550000-0000-4000-8000-000000000014', '5e550000-0000-4000-8000-000000000114'),
  ('svc', null, null, null, null, null, null, null, null, null, null, null);

insert into auth.users (id, email, raw_app_meta_data)
select p.user_id, p.email, '{"provider": "keycloak"}' from tests.personas as p where p.user_id is not null;
insert into public.profiles (id, first_name, last_name, badge)
select p.user_id, p.first_name, p.last_name, p.badge::public.member_badge
from tests.personas as p where p.user_id is not null;
-- U-SUS suspended for 7 days, U-BAN banned, U-NEW signed in but not onboarded (no 18+ attestation yet).
insert into public.profile_private (user_id, account_status, suspended_until, onboarded_at, badge_source)
select
  p.user_id,
  (case p.state when 'suspended' then 'suspended' when 'banned' then 'banned' else 'active' end)::public.account_status,
  case when p.state = 'suspended' then now() + interval '7 days' end,
  case when p.state <> 'not_onboarded' then now() - interval '30 days' end,
  'idp_role'
from tests.personas as p where p.user_id is not null;
insert into private.identity_links (user_id, provider, issuer, tid, oid, email)
select p.user_id, 'keycloak', 'http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev', p.tid, p.oid, p.email
from tests.personas as p where p.user_id is not null;
-- Each of those sessions stands in GoTrue's table, and the staff personas have a verified authenticator
-- (06 §4.5): the staff guard reads both.
insert into auth.sessions (id, user_id, created_at, updated_at, aal)
select p.session_id, p.user_id, now(), now(), case when p.code in ('MOD', 'ADM') then 'aal2' else 'aal1' end::auth.aal_level
from tests.personas as p where p.session_id is not null
union all
select p.stale_session_id, p.user_id, now(), now(), 'aal2'::auth.aal_level
from tests.personas as p where p.stale_session_id is not null;
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
select gen_random_uuid(), p.user_id, 'CoUSJ console', 'totp', 'verified', now(), now()
from tests.personas as p where p.code in ('MOD', 'ADM');
-- Every member's session has a fresh SSO; ADM also has one 11 minutes old (the 10-minute step-up fails).
insert into private.session_sso (session_id, user_id, sso_at)
select p.session_id, p.user_id, now() from tests.personas as p where p.session_id is not null
union all
select p.stale_session_id, p.user_id, now() - interval '11 minutes'
from tests.personas as p where p.stale_session_id is not null;
-- ADM is the admin (the deployment bootstrap, 06 §5.7), MOD the moderator ADM appointed.
insert into public.user_roles (user_id, role, granted_by, reason)
select p.user_id, 'admin'::public.staff_role, null::uuid, 'deployment bootstrap' from tests.personas as p where p.code = 'ADM'
union all
select m.user_id, 'moderator'::public.staff_role, a.user_id, 'moderation duty for the demo'
from tests.personas as m, tests.personas as a where m.code = 'MOD' and a.code = 'ADM';
select private.audit(null, 'role.bootstrap', 'user', p.user_id::text, '{"role": "admin"}', 'deployment bootstrap')
from tests.personas as p where p.code = 'ADM';

-- One row in every other table, so that a check that no persona reads a table is never vacuous. The fixture owns
-- the faculty list: the reference rows (B23's migration) go first, inside this test's transaction, so a check of
-- list_faculties reads the fixture's rows only. No profile names a seeded faculty here.
delete from public.faculties;
insert into public.faculties (code, name, kind, sort) values ('FXT', 'Faculty of Fixtures', 'faculty', 1);
insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
values
  ('fixture.member_row', 'true', '{"type":"boolean"}', 'member', false, 'fixture', 'P1', 'settings.fixture.help'),
  ('fixture.staff_row', 'true', '{"type":"boolean"}', 'staff', false, 'fixture', 'P1', 'settings.fixture.help');
insert into private.job_runs (job, finished_at, rows) values ('fixture.job', now(), 0);
insert into private.host_status (name, at, pct) values ('disk', now(), 40);
-- B43: one checkpoint and one bridge, anchored on the newest audit row, so the chain still verifies.
insert into private.audit_checkpoints (at, head_id, head_hash, purged)
select now(), a.id, a.row_hash, 0 from private.audit_log as a order by a.id desc limit 1;
insert into private.audit_bridges (checkpoint_id, row_id, row_hash, after_id)
select c.id, c.head_id, c.head_hash, null from private.audit_checkpoints as c order by c.id desc limit 1;

-- B11a (02 §12.1): every onboarded persona attested 18+ and accepted the charter and the privacy notice;
-- U-NEW has done none of it yet; U-DRV also attested the licence and insurance. U-DRV blocked U-BLK.
insert into public.attestations (user_id, kind, text_version)
select p.user_id, 'age_18_plus', 'age_18_plus@v1' from tests.personas as p
where p.user_id is not null and p.state <> 'not_onboarded';
insert into public.attestations (user_id, kind, text_version, valid_until)
select p.user_id, 'driver_licence_insurance', 'driver_licence_insurance@v1', now() + interval '12 months'
from tests.personas as p where p.code = 'U-DRV';
insert into public.consents (user_id, purpose, action, text_version)
select p.user_id, c.purpose::public.consent_purpose, 'grant', c.version
from tests.personas as p, (values ('charter', 'charter@v1'), ('privacy_notice', 'privacy@v1')) as c (purpose, version)
where p.user_id is not null and p.state <> 'not_onboarded';
insert into public.blocks (blocker_id, blocked_id)
select d.user_id, b.user_id from tests.personas as d, tests.personas as b where d.code = 'U-DRV' and b.code = 'U-BLK';
-- The published texts, a draft and a text scheduled for later (nobody reads the last two directly).
insert into public.legal_documents (kind, version, title, body_md, published_at) values
  ('charter', 'charter@v1', 'Community charter', 'The fixture charter.', now() - interval '30 days'),
  ('privacy_notice', 'privacy@v1', 'Privacy notice', 'The fixture privacy notice.', now() - interval '30 days'),
  ('licences', 'fixture_draft@v1', 'Draft', 'A draft.', null),
  ('licences', 'fixture_scheduled@v1', 'Scheduled', 'Published tomorrow.', now() + interval '1 day')
on conflict (kind, version) do nothing;
-- The 9 campuses come from supabase/seed.sql (all active); a closed one, and an active and a retired place.
insert into public.campuses (code, name, short_name, address, location, active, sort)
values ('FXTC', 'Fixture Campus', 'Fixture Campus', 'Fixture address', 'SRID=4326;POINT(35.6 33.9)', false, 99);
insert into public.places (name, kind, location, locality, district, active) values
  ('Fixture corner, Kaslik', 'landmark', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', 'Kesrouan', true),
  ('Fixture old meeting point', 'meeting_point', 'SRID=4326;POINT(35.5600 33.8700)', 'Mkalles', 'Metn', false);
-- B94: one town name, for the place-name search.
insert into private.place_names (name, location, locality, district) values
  ('Fixture town', 'SRID=4326;POINT(35.6500 33.9500)', 'Kesrouan', 'Kesrouan');
-- B23 part b1 (02 §6.2.3): a fixture day off for every campus and a closure of the fixture campus, on dates the
-- reference seed does not use.
insert into public.holidays (local_date, campus_id, name, kind) values ('2027-06-30', null, 'Fixture day off', 'usj');
insert into public.holidays (local_date, campus_id, name, kind)
select '2027-06-29', c.id, 'Fixture closure', 'closure' from public.campuses as c where c.code = 'FXTC';
-- B44: a day far ahead that never passes, for the matrix's delete call.
insert into public.holidays (local_date, campus_id, name, kind)
select current_date + 3100, c.id, 'Matrix fixture day', 'closure' from public.campuses as c where c.code = 'FXTC';

-- B11b (02 §6.13.1, §6.13.2): a finished idempotency key of U-DRV and a rate-limit counter.
insert into private.idempotency_keys (user_id, key, rpc, args_hash, response)
select p.user_id, 'f1000000-0000-4000-8000-000000000001', 'fixture_rpc', repeat('0', 64), '{"ok": true}'
from tests.personas as p where p.code = 'U-DRV';
insert into private.rate_limit_counters (action, subject, window_start, hits)
select 'fixture.action@60', p.user_id::text, date_trunc('minute', now()), 1 from tests.personas as p where p.code = 'U-DRV';

-- B13a (02 §6.6): U-DRV has one inbox row, one push token and the outbox row of that notification, U-ACC one
-- inbox row; nobody else has any. The outbox row's insert wakes nothing: no Edge Function address is in Vault.
insert into public.notifications (id, user_id, type, ctx, dedupe_key)
select 'a1300000-0000-4000-8000-000000000001', p.user_id, 'request.created', '{}', 'fixture:request.created'
from tests.personas as p where p.code = 'U-DRV';
insert into public.notifications (id, user_id, type, ctx, dedupe_key)
select 'a1300000-0000-4000-8000-000000000002', p.user_id, 'request.accepted', '{}', 'fixture:request.accepted'
from tests.personas as p where p.code = 'U-ACC';
insert into public.push_tokens (user_id, token, platform, app_version)
select p.user_id, 'ExponentPushToken[fixture-u-drv]', 'android', '1.0.0' from tests.personas as p where p.code = 'U-DRV';
-- B93: U-DRV has saved its notification switches (all still on), so the table has a row the policies can be read against.
insert into public.notification_preferences (member_id)
select p.user_id from tests.personas as p where p.code = 'U-DRV';
-- B91: a saved ride of U-ACC, so the table has a row the policy can be read against.
insert into public.saved_searches (id, member_id, campus_id, direction, pin, point_label, weekdays, window_start,
  window_end)
select 'a9100000-0000-4000-8000-000000000001', p.user_id, c.id, 'to_campus', 'SRID=4326;POINT(35.6 33.97)',
  'Antelias', 31, '07:00', '09:00'
from tests.personas as p, public.campuses as c where p.code = 'U-ACC' and c.code = 'CST';
insert into private.notification_outbox (notification_id, recipient_id, event_type, generic_key, priority, dedupe_key)
select 'a1300000-0000-4000-8000-000000000001', p.user_id, 'request.created', 'push.request', 'high',
  'fixture:request.created' from tests.personas as p where p.code = 'U-DRV';

-- B28 (02 §12.1): U-DRV drives T1, to CST tomorrow at 07:30 Beirut time with 3 seats, and T2, to CSM in two
-- days at 07:30, each with its two stops: the driver's start (a public corner, the Kaslik fixture place, never a
-- home) and the campus's reference point. B31 adds U-REQ's request RQ1 below; B33 the bookings.
-- B30 part 1a: each route is the straight line from the corner to the campus's point, 20.3 km and 22 min as
-- Q0's, so search_trips has a corridor to match (04 E6, E7).
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m,
  route_duration_s, route_version)
select t.id, d.day, p.user_id, c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik',
  (d.day + time '07:30') at time zone 'Asia/Beirut', (d.day + t.by) at time zone 'Asia/Beirut',
  (d.day + time '07:52') at time zone 'Asia/Beirut', (d.day + t.by + interval '30 minutes') at time zone 'Asia/Beirut',
  t.seats,
  extensions.st_makeline(extensions.st_geomfromtext('POINT(35.6267 33.9817)', 4326), c.location::extensions.geometry)::extensions.geography,
  20300, 1320, 1
from (values ('a2800000-0000-4000-8000-000000000001'::uuid, 'CST', 1, time '07:55', 3::smallint),
             ('a2800000-0000-4000-8000-000000000002'::uuid, 'CSM', 2, time '08:00', 3::smallint))
  as t (id, campus, days, by, seats)
cross join lateral (select (now() at time zone 'Asia/Beirut')::date + t.days as day) as d
join public.campuses as c on c.code = t.campus
join tests.personas as p on p.code = 'U-DRV';
insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
select t.id, 0, 'origin'::public.stop_kind, t.driver_id, t.home_pin, t.home_label, t.departure_at
from public.trips as t where t.id::text like 'a2800000-%'
union all
select t.id, 1, 'destination', null, c.location, c.short_name, t.planned_arrival_at
from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id::text like 'a2800000-%';

-- B57 part 1 (02 §6.11, §12.1; 08 §7.1): U-DRV's car V1 and an archived one, and a car of the suspended U-SUS, on two
-- fixture models (one retired). Sentinel X plates; fictitious figures.
insert into public.vehicle_models (slug, make, model, model_year_from, model_year_to, powertrain, fuel_grade, category,
  consumption_source, source_cycle, l_per_100km, co2_g_per_km, dataset_version, licence_note, active)
values ('fixture-hatch', 'Fixture', 'Hatch', 2015, 2024, 'ice', 'ron95', 'small_city', 'category', 'category', 7.0, 164,
  'fixture', 'Fictitious test row.', true),
  ('fixture-retired', 'Fixture', 'Retired', 2001, 2005, 'ice', 'ron95', 'compact', 'category', 'category', 7.7, 181,
  'fixture', 'Fictitious test row.', false);
insert into public.vehicles (id, owner_id, vehicle_model_id, model_year, colour, plate, is_default, archived_at)
select v.id::uuid, p.user_id, m.id, 2020, v.colour, v.plate, v.is_default, v.archived_at
from (values
  ('a5700000-0000-4000-8000-000000000001', 'U-DRV', 'grey', 'X100001', true, null::timestamptz),
  ('a5700000-0000-4000-8000-000000000002', 'U-DRV', 'red', 'X200002', false, now() - interval '1 month'),
  ('a5700000-0000-4000-8000-000000000003', 'U-SUS', 'blue', 'X300003', true, null)
) as v (id, code, colour, plate, is_default, archived_at)
join tests.personas as p on p.code = v.code
join public.vehicle_models as m on m.slug = 'fixture-hatch';

-- B31 part 1a (02 §12.1): RQ1, U-REQ's pending request on T1 from a public corner (Jounieh's highway exit, never
-- a home), expiring at least(departure − 15 min, now + 12 h) (03 DL-11). B31's planted removed pickup on T1, that a
-- requester never reads (a requester reads no stop row directly; B31 part 1a, round 2), is U-CXL's since B33,
-- written with its booking below.
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label,
  status, expires_at)
select 'a3100000-0000-4000-8000-000000000001', 'request', t.id, p.user_id, t.driver_id, 'occurrence',
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'pending',
  least(t.departure_at - interval '15 minutes', now() + interval '12 hours')
from public.trips as t join tests.personas as p on p.code = 'U-REQ'
where t.id = 'a2800000-0000-4000-8000-000000000001';

-- B32 part 1a (02 §12.1): the pins R1 (U-INV), R2 (U-PIN) and R3 (U-BLK), all to CST tomorrow, arrive by 08:00,
-- each at a public corner along T1's line (never a home), open until 15 min before their time (03 DL-11).
insert into public.passenger_requests (id, passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, expires_at)
select v.id::uuid, p.user_id, c.id, 'to_campus', v.pin::extensions.geography, v.label, 'arrive_by', d.day, time '08:00',
  (d.day + time '08:00') at time zone 'Asia/Beirut', (d.day + time '07:45') at time zone 'Asia/Beirut'
from (values ('a3200000-0000-4000-8000-000000000001', 'U-INV', 'SRID=4326;POINT(35.6078 33.9468)', 'Zouk Mikael highway bridge'),
             ('a3200000-0000-4000-8000-000000000002', 'U-PIN', 'SRID=4326;POINT(35.5951 33.9235)', 'Jal el Dib roundabout'),
             ('a3200000-0000-4000-8000-000000000003', 'U-BLK', 'SRID=4326;POINT(35.5825 33.9003)', 'Antelias square'))
  as v (id, code, pin, label)
cross join lateral (select (now() at time zone 'Asia/Beirut')::date + 1 as day) as d
join tests.personas as p on p.code = v.code
join public.campuses as c on c.code = 'CST';

-- B33 part 1a (02 §12.1, §6.4.5): B1, U-ACC's confirmed seat on T1, picked up at a public corner (Zouk Mosbeh's
-- roundabout, never a home) at seq 1 with its promised time, the campus moved to seq 2; T1 then has one seat
-- booked and route version 2 (the insertion's bump, 03 §3.7). And U-CXL's seat on T1, cancelled by the passenger
-- 1 h ago, its pickup removed (B31's planted stop). The window is T1's, snapshotted at confirmation. Written as the
-- owner in 03's order: the booking, its stop, then the booking's pickup_stop_id.
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s,
  window_start_at, window_end_at, confirmed_at, edit_seq_seen, cancelled_at, leg_duration_s)
select v.id::uuid, t.id, p.user_id, t.driver_id, v.status::public.booking_status, v.label, 660, t.departure_at,
  t.window_end_at, now() - interval '1 day', t.edit_seq, v.cancelled_at, 660
from (values ('a3300000-0000-4000-8000-000000000001', 'U-ACC', 'confirmed', 'Zouk Mosbeh roundabout', null::timestamptz),
             ('a3300000-0000-4000-8000-000000000002', 'U-CXL', 'cancelled_by_passenger', 'Jounieh highway exit',
              now() - interval '1 hour')) as v (id, code, status, label, cancelled_at)
join tests.personas as p on p.code = v.code
cross join public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
update public.trip_stops set seq = 2 where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'destination';
insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at,
  leg_distance_m, leg_duration_s, status)
select b.trip_id, 1, 'pickup', b.passenger_id, b.id, v.point::extensions.geography, b.pickup_label, e.eta, e.eta, 7200,
  660, v.status::public.stop_status
from (values ('a3300000-0000-4000-8000-000000000001', 'SRID=4326;POINT(35.6106 33.9532)', 'pending'),
             ('a3300000-0000-4000-8000-000000000002', 'SRID=4326;POINT(35.6176 33.9708)', 'removed')) as v (id, point, status)
join public.bookings as b on b.id = v.id::uuid
cross join lateral (select t.departure_at + interval '11 minutes' as eta from public.trips as t where t.id = b.trip_id) as e (eta);
-- B33 part 1a round 2 (DM-7): U-BLK's seat on T2, booked before U-DRV blocked U-BLK and cancelled by the driver
-- 2 h ago; across the block neither member reads it (02 §6.4.5 as built).
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen, cancelled_at)
select 'a3300000-0000-4000-8000-000000000003', t.id, p.user_id, t.driver_id, 'cancelled_by_driver', 'Jounieh highway exit',
  t.departure_at, t.window_end_at, now() - interval '2 days', t.edit_seq, now() - interval '2 hours'
from public.trips as t join tests.personas as p on p.code = 'U-BLK' where t.id = 'a2800000-0000-4000-8000-000000000002';
update public.bookings as b set pickup_stop_id = s.id
from public.trip_stops as s where s.booking_id = b.id and b.id::text like 'a3300000-%';
update public.trips set seats_booked = 1, route_version = 2 where id = 'a2800000-0000-4000-8000-000000000001';

-- B35 part 1a (02 §12.1, §6.5.1, §6.5.2): the conversations. B1's insert opened C1 (U-DRV and U-ACC) through the
-- booking trigger; its id is set to the house id before any message. Ccx (U-CXL's seat, cancelled 1 h ago) is still
-- writable for one more hour (cancel + chat.read_only_after_cancel); Cblk (U-BLK's seat on T2) was closed by
-- U-DRV's block, read-only since then (02 §6.5.1 "a block sets it to now", 03 §3.15). Both purge 30 days after the
-- booking's window. Written as the owner; fictitious English text only. C0 waits for T0 (B38).
update public.conversations set id = 'a3500000-0000-4000-8000-000000000001'
where booking_id = 'a3300000-0000-4000-8000-000000000001';
insert into public.conversations (id, trip_id, booking_id, driver_id, passenger_id, opened_at, read_only_at, purge_after,
  closed_reason)
select v.id::uuid, b.trip_id, b.id, b.driver_id, b.passenger_id, b.confirmed_at, v.read_only_at,
  b.window_end_at + interval '30 days', v.reason
from (values ('a3500000-0000-4000-8000-000000000002', 'a3300000-0000-4000-8000-000000000002',
              (select cancelled_at + interval '2 hours' from public.bookings where id = 'a3300000-0000-4000-8000-000000000002'),
              'booking_cancelled'),
             ('a3500000-0000-4000-8000-000000000003', 'a3300000-0000-4000-8000-000000000003', now() - interval '1 second',
              'blocked')) as v (id, booking, read_only_at, reason)
join public.bookings as b on b.id = v.booking::uuid;
insert into public.messages (conversation_id, sender_id, kind, body, quick_reply_code, created_at)
select v.conv::uuid, p.user_id, v.kind::public.message_kind, v.body, v.code_qr, now() - v.ago::interval
from (values
  ('a3500000-0000-4000-8000-000000000001', 'U-DRV', 'text', 'Hi, I will be at the roundabout at 07:41.', null, '3 hours'),
  ('a3500000-0000-4000-8000-000000000001', 'U-ACC', 'text', 'Great, see you there.', null, '2 hours'),
  ('a3500000-0000-4000-8000-000000000001', 'U-ACC', 'quick_reply', 'running_5_late', 'running_5_late', '1 hour'),
  ('a3500000-0000-4000-8000-000000000002', 'U-CXL', 'text', 'Sorry, my class moved, I cancelled.', null, '50 minutes'),
  ('a3500000-0000-4000-8000-000000000002', 'U-DRV', 'text', 'No problem, next time.', null, '45 minutes'),
  ('a3500000-0000-4000-8000-000000000003', 'U-BLK', 'text', 'Hello, where is the pickup?', null, '40 hours'),
  ('a3500000-0000-4000-8000-000000000003', 'U-DRV', 'text', 'At the highway exit.', null, '39 hours')
) as v (conv, code, kind, body, code_qr, ago)
join tests.personas as p on p.code = v.code
-- B35 part 2b: ids in the order of the times, as sending gives them (the reads page by id).
order by now() - v.ago::interval;
update public.conversations as c set last_message_at = m.last
from (select conversation_id, max(created_at) as last from public.messages group by conversation_id) as m
where m.conversation_id = c.id;
-- B92 part 1: G1, the group of T2 (the flag is off, so it is written as the owner, not by the booking trigger): U-DRV,
-- U-ACC and U-BLK (blocked by U-DRV: the block hides their rows from each other, X7-3) current, U-CXL gone.
insert into public.conversations (id, trip_id, kind, topic_key, read_only_at, purge_after)
select 'a3500000-0000-4000-8000-000000000004', t.id, 'trip_group', 'a3510000-0000-4000-8000-000000000004',
  t.window_end_at + interval '7 days', t.window_end_at + interval '30 days'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
insert into public.conversation_members (conversation_id, member_id, left_at)
select 'a3500000-0000-4000-8000-000000000004', p.user_id, case when p.code = 'U-CXL' then now() end
from tests.personas as p where p.code in ('U-DRV', 'U-ACC', 'U-BLK', 'U-CXL');
-- B92 part 2: one line in G1, so the matrix has a group row to refuse.
insert into public.messages (conversation_id, sender_id, kind, body)
select 'a3500000-0000-4000-8000-000000000004', p.user_id, 'text', 'Fixture group line'
from tests.personas as p where p.code = 'U-ACC';
-- B36 part 3a (02 §6.3.5): TC1, U-DRV's edit of T2's note (edit_seq 1 to 2), after U-BLK's seat on T2 was
-- cancelled, so nobody was told. One trip_changes row, as update_trip writes it.
update public.trips set notes = 'Fixture note', edit_seq = 2 where id = 'a2800000-0000-4000-8000-000000000002';
insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields)
select t.id, 2, t.driver_id, 'member', '{"notes": [null, "Fixture note"]}'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';

-- B38 part 1b (02 §6.8.1): RE1, U-CXL's confirmed late cancellation of their seat on T1 (bx), stamped at the
-- cancellation. Planted for the matrix: bx was cancelled hours before departure, which BK-9 would not count as late,
-- so lead_s is a fixed 90 minutes, under 03 BK-9's 2 h, as a real late cancel's would be (review round 1, F1); whether a cancellation is late
-- is the cancel function's rule (B36), not the table's. A late cancel never touches the Verified mark (S0-38).
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, lead_s, status, created_at)
select b.passenger_id, 'passenger', 'late_cancel', b.trip_id, b.id, 5400, 'confirmed', b.cancelled_at
from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000002';

-- B38 part 1c (02 §6.10.2): the matrix's timeline rows, planted on T1 (the writers come with B38's RPCs), stamped on
-- T1's own day in its order, though T1 has not run (the policy reads no time; review round 1, F3): AE2 and AE3,
-- U-DRV's "at the pickup" on B1 (U-ACC's seat) and on bx (U-CXL's, which U-CXL then cancelled) at the pickup's
-- time; AE1, T1's trip-level arrival tapped by U-DRV. Coarse buckets only, never a position.
insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, received_at, evidence)
select 'a2800000-0000-4000-8000-000000000001', v.booking_id::uuid, v.kind, 'driver_tap', t.driver_id,
  t.departure_at + v.after, '{"dist_bucket": "le150", "acc_bucket": "le20"}'
from (values ('a3300000-0000-4000-8000-000000000001', 'at_pickup', interval '11 minutes'),
             ('a3300000-0000-4000-8000-000000000002', 'at_pickup', interval '11 minutes'),
             (null, 'arrived', interval '40 minutes'))
  as v (booking_id, kind, after)
cross join public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';

-- B38 part 1d (02 §6.8.2): DP1, the matrix's dispute, planted on T1 (the writers come with B38's RPCs): U-ACC
-- contests a "no-show" on B1, against U-DRV, open for 24 h. B1 itself stays confirmed: the booking's state is the
-- RPC's (BK-12), not the table's, and no other fixture reads it.
insert into public.disputes (id, subject, trip_id, booking_id, opened_by, opened_role, against_user_id, reason_code,
  window_ends_at)
select 'a3800000-0000-4000-8000-0000000000d1', 'passenger_no_show', b.trip_id, b.id, b.passenger_id, 'passenger',
  b.driver_id, 'i_was_there', now() + interval '1 day'
from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001';

-- B38 pickup code (02 §6.4.6): PC1, B1's code, as get_pickup_code would make it. Fictitious.
insert into private.pickup_codes (booking_id, code)
values ('a3300000-0000-4000-8000-000000000001', '4821');

-- B39 part 2 (02 §12.1): RP1, U-ACC's report on U-DRV from C1 ("asked me for cash", the seeded report of 06 §9.3's
-- acceptance), taken by MOD (in_review). Its evidence as create_report builds it (schema v1, role labels, no
-- address). C1's legal hold is left as B35's fixtures have it. Written as the owner; fictitious text only.
insert into public.reports (id, reporter_id, target_kind, target_user_id, trip_id, booking_id, conversation_id, category,
  source, note, evidence, status, assigned_to)
select 'a3900000-0000-4000-8000-000000000001', a.user_id, 'member', d.user_id, 'a2800000-0000-4000-8000-000000000001',
  'a3300000-0000-4000-8000-000000000001', 'a3500000-0000-4000-8000-000000000001', 'asked_for_cash_or_fare', 'chat',
  'The driver asked me for cash.',
  jsonb_build_object('schema', 1, 'captured_at', now(),
    'target', jsonb_build_object('user_id', d.user_id, 'display_name', 'Karim Haddad', 'faculty', null),
    'trip', null, 'messages', '[]'::jsonb, 'request_note', null, 'photo_path', null, 'rating', null),
  'in_review', m.user_id
from tests.personas as a, tests.personas as d, tests.personas as m
where a.code = 'U-ACC' and d.code = 'U-DRV' and m.code = 'MOD';

-- B40 part 1a (02 §12.1, §6.7.3, §6.1.11): MA1, MOD's 7-day suspension of U-SUS (the persona is suspended for 7 days
-- above; the action starts now and ends 7 days later, as suspended_until says), and MA2, ADM's ban of U-BAN with its banned_subjects row
-- (a keyed hash in production; here the sha256 of a fictitious label). Written as the owner; fictitious text only.
insert into public.moderation_actions (id, target_user_id, moderator_id, action, suspend_days, starts_at, ends_at, reason,
  user_message)
select 'a4000000-0000-4000-8000-000000000001', t.user_id, m.user_id, 'suspend', 7, now(),
  now() + interval '7 days', 'Repeated rude messages to a co-passenger.',
  'Your account is paused for 7 days after rude messages.'
from tests.personas as t, tests.personas as m where t.code = 'U-SUS' and m.code = 'MOD';
insert into public.moderation_actions (id, target_user_id, moderator_id, action, starts_at, reason, user_message)
select 'a4000000-0000-4000-8000-000000000002', t.user_id, m.user_id, 'ban', now() - interval '30 days',
  'Fictitious persona banned after a confirmed safety report.', 'Your account was closed after a safety report.'
from tests.personas as t, tests.personas as m where t.code = 'U-BAN' and m.code = 'ADM';
insert into private.banned_subjects (subject_hash, action_id)
values (pg_catalog.sha256('fixture:omar.zein'::bytea), 'a4000000-0000-4000-8000-000000000002');

-- B29 part 1a (02 §12.1): U-DRV's series S1, to CST every weekday at 07:30, at CST by 07:55, 3 seats, from the
-- Kaslik corner with Q0's base route (20.3 km, 22 min), started on Mon 30 Nov 2026 (a fixed date, so the job's
-- tests at 2027 instants never expire). U-ACC's standing booking SB1 is below, with series_bookings (B37).
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on, route_line, route_distance_m,
  route_duration_s)
select 'a2900000-0000-4000-8000-000000000001', p.user_id, c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)',
  'Kaslik', '{1,2,3,4,5}', '07:30', '07:55', 3, '2026-11-30',
  extensions.st_makeline(extensions.st_geomfromtext('POINT(35.6267 33.9817)', 4326), c.location::extensions.geometry)::extensions.geography,
  20300, 1320
from tests.personas as p join public.campuses as c on c.code = 'CST' where p.code = 'U-DRV';

-- B29 part 1b (02 §6.3.2, §12.1): S1's skipped date, written by U-DRV (a fixed date, so no instant makes it stale).
insert into public.trip_series_exceptions (series_id, local_date, kind, created_by)
select 'a2900000-0000-4000-8000-000000000001', '2027-07-05', 'skip', p.user_id
from tests.personas as p where p.code = 'U-DRV';

-- B29 part 3 (02 §6.3.3): one wall-time row, on T1, so the matrix has a row nobody may read (the trips triggers
-- write them for series occurrences only, and the fixture has none). Written as the owner.
insert into private.series_trip_times (trip_id, local_departure, local_latest_arrival)
select t.id, t.departure_at at time zone 'Asia/Beirut', t.latest_arrival_at at time zone 'Asia/Beirut'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
-- B37 part 1 (02 §6.4.4, §12.1): SB1, U-ACC's standing Monday on S1, picked up at Zouk Mosbeh 5 minutes after the
-- departure (a fixed row, no instant makes it stale); the driver is the series' driver.
insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
select 'a3700000-0000-4000-8000-000000000001', 'a2900000-0000-4000-8000-000000000001', acc.user_id, drv.user_id, 1,
  'Zouk Mosbeh', 300
from tests.personas as acc, tests.personas as drv where acc.code = 'U-ACC' and drv.code = 'U-DRV';

-- B15 slice (02 §6.4.2): Q0, U-DRV's publish quote from the Kaslik corner to CST, 10 minutes valid. Written as
-- the owner, as svc.store_route_quote would write it; nobody but the server reads it. It is for the departure
-- the publish tests send, in three days at 07:30 Beirut time: publish_trip refuses a quote made for another
-- departure (B28 quote-departure check).
insert into private.route_quotes (id, mode, requested_by, inputs_hash, stops, route_line, distance_m, duration_s,
  detour_m, detour_s, provider, base_distance_m, base_duration_s, expires_at)
select 'a1500000-0000-4000-8000-000000000001', 'publish', p.user_id, repeat('a', 64),
  jsonb_build_array(
    jsonb_build_object('seq', 0, 'kind', 'origin', 'point', '[35.6267, 33.9817]'::jsonb, 'label', 'Kaslik',
      'eta_at', ((now() at time zone 'Asia/Beirut')::date + 3 + time '07:30') at time zone 'Asia/Beirut'),
    jsonb_build_object('seq', 1, 'kind', 'destination',
      'point', jsonb_build_array(extensions.st_x(c.location::extensions.geometry), extensions.st_y(c.location::extensions.geometry)),
      'label', c.short_name,
      'eta_at', ((now() at time zone 'Asia/Beirut')::date + 3 + time '07:52') at time zone 'Asia/Beirut')),
  extensions.st_makeline(extensions.st_geomfromtext('POINT(35.6267 33.9817)', 4326), c.location::extensions.geometry)::extensions.geography,
  20300, 1320, 0, 0, 'osrm', 20300, 1320, now() + interval '10 minutes'
from tests.personas as p join public.campuses as c on c.code = 'CST' where p.code = 'U-DRV';

-- B33 part 1a (02 §6.4.2): Q1, U-DRV's insert quote for RQ1 on T1 at route version 2, 10 minutes valid: the
-- start, RQ1's new pickup (the Jounieh highway exit, before B1's on the way), B1's pickup at its live ETA and
-- promise (+11 min, so no shift) and the campus, the existing stops with their ids and every leg, as part 2a's
-- svc.store_route_quote takes it. Written as the owner, as the store would write it.
insert into private.route_quotes (id, trip_id, route_version, mode, subject_request_id, requested_by, inputs_hash, stops,
  route_line, distance_m, duration_s, detour_m, detour_s, campus_eta_at, provider, base_distance_m, base_duration_s, expires_at)
select 'a1500000-0000-4000-8000-000000000002', t.id, 2, 'insert', 'a3100000-0000-4000-8000-000000000001', t.driver_id,
  repeat('1', 64),
  jsonb_build_array(
    jsonb_build_object('seq', 0, 'kind', 'origin', 'stop_id', o.id, 'point', '[35.6267, 33.9817]'::jsonb, 'label', 'Kaslik',
      'eta_at', t.departure_at),
    jsonb_build_object('seq', 1, 'kind', 'pickup', 'point', '[35.6176, 33.9708]'::jsonb, 'label', 'Jounieh highway exit',
      'eta_at', t.departure_at + interval '4 minutes', 'leg_distance_m', 1500, 'leg_duration_s', 240),
    jsonb_build_object('seq', 2, 'kind', 'pickup', 'stop_id', b.id, 'point', '[35.6106, 33.9532]'::jsonb,
      'label', 'Zouk Mosbeh roundabout', 'eta_at', t.departure_at + interval '11 minutes',
      'promised_at', t.departure_at + interval '11 minutes', 'leg_distance_m', 2100, 'leg_duration_s', 660),
    jsonb_build_object('seq', 3, 'kind', 'destination', 'stop_id', d.id,
      'point', jsonb_build_array(extensions.st_x(c.location::extensions.geometry), extensions.st_y(c.location::extensions.geometry)),
      'label', c.short_name, 'eta_at', t.departure_at + interval '24 minutes', 'leg_distance_m', 17300, 'leg_duration_s', 540)),
  extensions.st_makeline(extensions.st_geomfromtext('POINT(35.6267 33.9817)', 4326), c.location::extensions.geometry)::extensions.geography,
  20900, 1440, 600, 120, t.departure_at + interval '24 minutes', 'osrm', 20300, 1320, now() + interval '10 minutes'
from public.trips as t join public.campuses as c on c.id = t.campus_id
join public.trip_stops as o on o.trip_id = t.id and o.kind = 'origin'
join public.trip_stops as b on b.trip_id = t.id and b.kind = 'pickup' and b.status = 'pending'
join public.trip_stops as d on d.trip_id = t.id and d.kind = 'destination'
where t.id = 'a2800000-0000-4000-8000-000000000001';

-- B32 part 3a (02 §6.4.2): QI2, U-DRV's invite quote for R2 on T1 at route version 2, 10 minutes valid, as part 4's
-- trip-quote invite mode will store it: the live stops with their ids, R2's new pickup (Jal el Dib's roundabout)
-- after B1's, then the campus; 90 s and 400 m of detour, the promise kept.
insert into private.route_quotes (id, trip_id, route_version, mode, subject_passenger_request_id, requested_by,
  inputs_hash, stops, route_line, distance_m, duration_s, detour_m, detour_s, campus_eta_at, provider, base_distance_m,
  base_duration_s, expires_at)
select 'a1500000-0000-4000-8000-000000000003', t.id, 2, 'invite', 'a3200000-0000-4000-8000-000000000002', t.driver_id,
  repeat('3', 64),
  jsonb_build_array(
    jsonb_build_object('seq', 0, 'kind', 'origin', 'stop_id', o.id, 'point', '[35.6267, 33.9817]'::jsonb, 'label', 'Kaslik',
      'eta_at', t.departure_at),
    jsonb_build_object('seq', 1, 'kind', 'pickup', 'stop_id', b.id, 'point', '[35.6106, 33.9532]'::jsonb,
      'label', 'Zouk Mosbeh roundabout', 'eta_at', t.departure_at + interval '11 minutes',
      'promised_at', t.departure_at + interval '11 minutes', 'leg_distance_m', 3600, 'leg_duration_s', 660),
    jsonb_build_object('seq', 2, 'kind', 'pickup', 'point', '[35.5951, 33.9235]'::jsonb, 'label', 'Jal el Dib roundabout',
      'eta_at', t.departure_at + interval '16 minutes', 'leg_distance_m', 3700, 'leg_duration_s', 300),
    jsonb_build_object('seq', 3, 'kind', 'destination', 'stop_id', d.id,
      'point', jsonb_build_array(extensions.st_x(c.location::extensions.geometry), extensions.st_y(c.location::extensions.geometry)),
      'label', c.short_name, 'eta_at', t.departure_at + interval '23 minutes', 'leg_distance_m', 13400, 'leg_duration_s', 450)),
  extensions.st_makeline(extensions.st_geomfromtext('POINT(35.6267 33.9817)', 4326), c.location::extensions.geometry)::extensions.geography,
  20700, 1410, 400, 90, t.departure_at + interval '23 minutes', 'osrm', 20300, 1320, now() + interval '10 minutes'
from public.trips as t join public.campuses as c on c.id = t.campus_id
join public.trip_stops as o on o.trip_id = t.id and o.kind = 'origin'
join public.trip_stops as b on b.trip_id = t.id and b.kind = 'pickup' and b.status = 'pending'
join public.trip_stops as d on d.trip_id = t.id and d.kind = 'destination'
where t.id = 'a2800000-0000-4000-8000-000000000001';

-- A closed day of a past semester (B72, 02 §6.11.7), so the matrix proves nobody reads one.
insert into private.impact_steps (semester, closed_through) values ('2026-02-01', '2026-02-10');

-- B28 part 2a (03 §4.2 step 11; the student, Sat 28 Nov 2026): publishing needs the current live-location
-- consent, so the fixtures publish a live_location@v2 notice, a PLACEHOLDER text (the real one is the
-- student's, doc item 7), and U-DRV grants it.
insert into public.legal_documents (kind, version, title, body_md, published_at) values
  ('live_location_notice', 'live_location@v2', 'PLACEHOLDER live-location notice',
   'PLACEHOLDER: not the real text. The fixture notice for publishing trips.', now() - interval '30 days')
on conflict (kind, version) do nothing;
insert into public.consents (user_id, purpose, action, text_version)
select p.user_id, 'live_location', 'grant', 'live_location@v2' from tests.personas as p where p.code = 'U-DRV';
-- B15 part 4a (02 §6.2.4): one cached route, the Kaslik corner to CST, as svc.store_route writes it. Nobody but
-- the server reads it.
-- 02 S0-124b: U-PAST's home point (a fictitious place), the one row the home-point reads are denied.
insert into private.home_points (user_id, location)
select p.user_id, extensions.st_setsrid(extensions.st_makepoint(35.62, 33.98), 4326)::extensions.geography
from tests.personas as p where p.code = 'U-PAST';

insert into private.route_cache (key, route_line, distance_m, duration_s, legs, source)
select repeat('e', 64),
  extensions.st_makeline(extensions.st_geomfromtext('POINT(35.6267 33.9817)', 4326), c.location::extensions.geometry)::extensions.geography,
  20300, 1320, '[{"distance_m": 20300, "duration_s": 1320}]', 'osrm'
from public.campuses as c where c.code = 'CST';

-- B38a part 1 (02 §6.10.1): LS1, T1's live session, active for two hours, as start_live_session would write it
-- (metadata only; no position exists anywhere). The tests that start a session end this one first.
insert into public.live_sessions (id, trip_id, driver_id, consent_version, started_at, expires_at)
select 'a3a00000-0000-4000-8000-000000000001', t.id, t.driver_id, 'live_location@v2', now(), now() + interval '2 hours'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';

-- B43 part 1 (02 §6.1.10): U-DRV's export of three days ago, built, handed out and expired since; U-PAST's export
-- of two days ago that never finished (requested) and one that is building now, which svc.export_mark_ready's matrix
-- call closes (its next_allowed_at is already past, so no persona has an export that counts against its day, and
-- each may request one).
insert into public.data_exports (id, user_id, status, object_path, requested_at, ready_at, expires_at, next_allowed_at)
select 'e4300000-0000-4000-8000-000000000001', p.user_id, 'expired',
  p.user_id::text || '/e4300000-0000-4000-8000-000000000001.zip', now() - interval '3 days',
  now() - interval '3 days', now() - interval '2 days', now() - interval '2 days'
from tests.personas as p where p.code = 'U-DRV';
insert into public.data_exports (id, user_id, status, requested_at, next_allowed_at)
select x.id::uuid, p.user_id, x.status::public.export_status, now() - x.age, now() - interval '1 minute'
from tests.personas as p,
  (values ('e4300000-0000-4000-8000-000000000002', 'requested', interval '2 days'),
    ('e4300000-0000-4000-8000-000000000003', 'building', interval '1 minute')) as x (id, status, age)
where p.code = 'U-PAST';
-- B43 part 2: U-DRV's second export, asked a minute ago and not built yet, which svc.export_account's matrix call takes
-- (requested to building); like the others it does not count against the day.
insert into public.data_exports (id, user_id, status, requested_at, next_allowed_at)
select 'e4300000-0000-4000-8000-000000000004', p.user_id, 'requested', now() - interval '1 minute',
  now() - interval '1 second'
from tests.personas as p where p.code = 'U-DRV';

-- B69 part 1 (02 §6.11.3 to §6.11.5): one row of each status in the three price tables, with made-up prices, a made-up
-- hash and dates of 2025, away from the seeded rows. Members read the approved and superseded ones.
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
select 'ron95', x.price, x.day::date, 'ipt', 'https://prices.example.test/fuel', repeat('a', 64),
  x.status::public.price_status, case when x.status <> 'pending' then now() end, 'Fixture row.'
from (values (1000000, '2025-01-07', 'superseded'), (1100000, '2025-01-14', 'approved'),
  (1300000, '2025-01-28', 'rejected')) as x (price, day, status);
-- The waiting row has a fixed id: members never read it (RLS), so the RPC matrix names it by number.
insert into public.fuel_prices (id, grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  reason)
overriding system value
values (900001, 'ron95', 1200000, '2025-01-21', 'ipt', 'https://prices.example.test/fuel', repeat('a', 64), 'pending',
  'Fixture row.');
insert into public.electricity_prices (tier, period_month, price_lbp_per_kwh, source_url, status, reason)
select 'urban_below_700m', x.day::date, 40000, 'https://prices.example.test/power', x.status::public.price_status,
  'Fixture row.'
from (values ('2025-01-01', 'superseded'), ('2025-02-01', 'approved'), ('2025-03-01', 'pending'),
  ('2025-04-01', 'rejected')) as x (day, status);
insert into public.fx_rates (rate_lbp_per_usd, effective_on, source_url, status, reason)
select 90000, x.day::date, 'https://prices.example.test/rate', x.status::public.price_status, 'Fixture row.'
from (values ('2025-01-01', 'superseded'), ('2025-02-01', 'approved'), ('2025-03-01', 'pending'),
  ('2025-04-01', 'rejected')) as x (day, status);

-- B75 part 1 (02 §6.9.1): RA1, U-ACC's rating of U-DRV on B1, not revealed; RA2, U-DRV's of U-CXL on bx, revealed. Planted
-- for the matrix's ratings rows (the writer is submit_rating).
insert into public.ratings (id, booking_id, trip_id, rater_id, ratee_id, ratee_role, stars, window_closes_at, revealed_at)
select v.id::uuid, b.id, b.trip_id, x.user_id, y.user_id, v.role::public.trip_role, 5, now() + interval '7 days', v.revealed
from (values ('a3b00000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'U-ACC', 'U-DRV', 'driver',
    null::timestamptz),
  ('a3b00000-0000-4000-8000-000000000002', 'a3300000-0000-4000-8000-000000000002', 'U-DRV', 'U-CXL', 'passenger', now()))
  as v (id, booking, rater, ratee, role, revealed)
join public.bookings as b on b.id = v.booking::uuid
join tests.personas as x on x.code = v.rater
join tests.personas as y on y.code = v.ratee;
-- IR1 (B72, 02 §6.11.7): B1's frozen Impact USJ figure, for who may read it. The figures are golden I1's.
insert into public.impact_records (booking_id, trip_id, campus_id, occurred_on, on_board_m, direct_m,
  detour_share_m, s_p, l_cf_per_100km, k, litres_avoided_ml, co2_avoided_g, method_version)
select b.id, b.trip_id, t.campus_id, (t.departure_at at time zone 'Asia/Beirut')::date, 20300, 20300, 0, 1, 6.8796, 1.14,
  1592, 3738, 'v1'
from public.bookings as b join public.trips as t on t.id = b.trip_id
where b.id = 'a3300000-0000-4000-8000-000000000001';

-- B43 part 5b (03 §3.18): a member who asked to delete their account 11 days ago and has nothing left, so svc.delete_account's
-- matrix call can succeed. Not a persona: no session, no role, no row in tests.personas, so no generated test calls as them.
insert into auth.users (id, email, raw_app_meta_data)
values ('b4300000-0000-4000-8000-0000000000de', 'qzx.wvk@net.demo.usj.test', '{"provider": "keycloak"}');
insert into public.profiles (id, first_name, last_name, badge)
values ('b4300000-0000-4000-8000-0000000000de', 'Qzx', 'Wvk', 'student');
insert into public.profile_private (user_id, account_status, onboarded_at, badge_source, deletion_requested_at)
values ('b4300000-0000-4000-8000-0000000000de', 'active', now() - interval '30 days', 'idp_role', now() - interval '11 days');
-- Onboarded like every persona: the age attestation and the two consents of the published texts, so that a migration that
-- re-runs complete_onboarding for each onboarded member (the demo legal texts, B45) leaves this member onboarded.
insert into public.attestations (user_id, kind, text_version)
values ('b4300000-0000-4000-8000-0000000000de', 'age_18_plus', 'age_18_plus@v1');
insert into public.consents (user_id, purpose, action, text_version)
select 'b4300000-0000-4000-8000-0000000000de', c.purpose::public.consent_purpose, 'grant', c.version
from (values ('charter', 'charter@v1'), ('privacy_notice', 'privacy@v1')) as c (purpose, version);

-- B82: one balanced movement between two system accounts of the test wallet, so the matrix has rows to be refused.
-- No member holds an account here.
select private.post_journal('admin_adjust', 'fixture:wallet', 'adjustment', 'b8200000-0000-4000-8000-0000000000ff',
  jsonb_build_array(
    jsonb_build_object('account', private.wallet_account(null, 'platform_writeoff'), 'amount', -1),
    jsonb_build_object('account', private.wallet_account(null, 'ext_withdraw_clearing'), 'amount', 1)),
  null, 'fixture row');
-- A settled hold with no member on it, on the seat the driver cancelled.
insert into wallet.wallet_holds (booking_id, held_minor, returned_minor, status, outcome, rule, settled_at)
values ('a3300000-0000-4000-8000-000000000003', 1, 1, 'settled', 'returned', 'admin', now());

-- B58: one photo waiting for its deletion, of no persona (the object name of a member already gone).
insert into private.storage_deletions (bucket, path)
values ('avatars', '00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000000.jpg');

-- The canary (08 §7.5): the harness's own table, with RLS on and no policy and no grant, as the matrix
-- says. In the canary run the test-only supabase/canary/canary-wrong-policy.sql has created it first, with
-- a wrong policy, and this keeps that one.
create table if not exists private.canary (id int primary key, note text not null);
alter table private.canary enable row level security;
insert into private.canary (id, note) values (1, 'the canary row') on conflict (id) do nothing;
\else
select plan(1);
select is(
  (select count(*)::int from auth.users where id::text like '5b000000-0000-4000-8000-%'),
  0,
  'no persona account of the fixtures persists outside a test transaction (B10)'
);
select * from finish();
\endif
