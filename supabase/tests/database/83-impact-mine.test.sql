-- B72 part 2a (design 04 §8, 05 M15b): a member reads its own impact figures and stores its answer to "Without
-- CoUSJ, how would you usually make this trip?". USJ's totals are not given yet (decisions log, B72-2), and nothing
-- is ever a zero that stands for "no figure". Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(12);
set local search_path = "$user", public, extensions;

create function pg_temp.as_member(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  execute p_sql into v;
  perform set_config('role', 'none', true);
  return v;
end;
$$;
create function pg_temp.summary(p_code text) returns jsonb
language sql as $$ select pg_temp.as_member(p_code, 'select public.get_impact_summary()') $$;

select is(pg_temp.summary('U-ACC'), '{"mine": null, "community": null, "counterfactual": null}'::jsonb,
  'flag off: no figure at all');
select throws_ok($$select pg_temp.as_member('U-ACC', 'select public.set_commute_counterfactual(''drive_alone'')')$$,
  'PT400', 'invalid_input', 'flag off: no answer is collected');

update public.app_settings set value = 'true' where key = 'features.pricing';

select is(pg_temp.summary('U-DRV'), '{"mine": null, "community": null, "counterfactual": "not_answered"}'::jsonb,
  'no record of its own: not available, never zero');
select is(pg_temp.summary('U-ACC') -> 'mine',
  '{"rides": 1, "on_board_m": 20300, "co2_g": 3738, "litres_ml": 1592, "money_minor": null}'::jsonb,
  'its own figures; no money yet');
select is(pg_temp.as_member('U-ACC', 'select public.set_commute_counterfactual(''drive_alone'')'),
  '{"counterfactual": "drive_alone"}'::jsonb, 'the answer is stored');
select is(pg_temp.summary('U-ACC') ->> 'counterfactual', 'drive_alone', 'and read back');
select is((select string_agg(t.code, ',' order by t.code) from public.profile_private as p
    join tests.personas as t on t.user_id = p.user_id where p.commute_counterfactual <> 'not_answered'),
  'U-ACC', 'only the caller''s own row changed');
select throws_ok($$select pg_temp.as_member('U-ACC', 'select public.set_commute_counterfactual(null)')$$,
  'PT400', 'invalid_input', 'no null answer');
select throws_ok($$select pg_temp.as_member('U-ACC', 'select public.set_commute_counterfactual(''teleport'')')$$,
  'PT400', 'invalid_input', 'no answer outside the list');

-- A block between the passenger and the driver hides the row from the direct read, not from the member's own sum.
set session_replication_role = replica;
insert into public.blocks (blocker_id, blocked_id)
select p.user_id, d.user_id from tests.personas as p, tests.personas as d where p.code = 'U-ACC' and d.code = 'U-DRV';
set session_replication_role = origin;
select is(pg_temp.summary('U-ACC') -> 'mine' -> 'rides', '1'::jsonb, 'a block keeps the member''s own past ride');

-- Money is given only once every ride in the figure has a price (B69): a part of it would read as the whole.
set session_replication_role = replica;
insert into public.bookings
select (jsonb_populate_record(null::public.bookings, to_jsonb(b) || jsonb_build_object(
  'id', 'a3300000-0000-4000-8000-000000000701', 'ride_request_id', null, 'status', 'completed',
  'pickup_stop_id', null))).*
from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001';
insert into public.impact_records
select (jsonb_populate_record(null::public.impact_records, to_jsonb(r) || jsonb_build_object(
  'booking_id', 'a3300000-0000-4000-8000-000000000701', 'money_saved_minor', 100))).*
from public.impact_records as r where r.booking_id = 'a3300000-0000-4000-8000-000000000001';
set session_replication_role = origin;
select is(pg_temp.summary('U-ACC') -> 'mine',
  '{"rides": 2, "on_board_m": 40600, "co2_g": 7476, "litres_ml": 3184, "money_minor": null}'::jsonb,
  'one ride without a price: no money figure');

-- The export holds the member's own impact rows alone.
set session_replication_role = replica;
insert into public.bookings
select (jsonb_populate_record(null::public.bookings, to_jsonb(b) || jsonb_build_object(
  'id', 'a3300000-0000-4000-8000-000000000702', 'ride_request_id', null, 'status', 'completed', 'pickup_stop_id', null,
  'passenger_id', (select user_id from tests.personas where code = 'U-INV')))).*
from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001';
insert into public.impact_records
select (jsonb_populate_record(null::public.impact_records, to_jsonb(r) || jsonb_build_object(
  'booking_id', 'a3300000-0000-4000-8000-000000000702'))).*
from public.impact_records as r where r.booking_id = 'a3300000-0000-4000-8000-000000000001';
set session_replication_role = origin;
select results_eq($$select i ->> 'booking_id' from jsonb_array_elements(private.export_data(
    (select user_id from tests.personas where code = 'U-ACC')) -> 'impact') as i order by 1$$,
  $$values ('a3300000-0000-4000-8000-000000000001'), ('a3300000-0000-4000-8000-000000000701')$$,
  'the export holds no other member''s impact rows');
select * from finish();
rollback;
