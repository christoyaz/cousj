-- B72 part 2 (design 04 §8, 02 §7.1, 05 M15b): what a member reads of the impact figures, and its answer to
-- "Without CoUSJ, how would you usually make this trip?". Nothing is ever a zero that stands for "no figure".
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(19);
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

select is(private.semester_start('2026-09-01'), '2026-09-01'::date, 'the first semester starts on 1 September');
select is(private.semester_start('2027-01-31'), '2026-09-01'::date, 'and runs to the end of January');
select is(private.semester_start('2027-02-01'), '2027-02-01'::date, 'the second starts on 1 February');
select is(private.semester_start('2027-08-31'), '2027-02-01'::date, 'and runs to the end of August');

select is(pg_temp.summary('U-ACC'), '{"mine": null, "community": null, "counterfactual": null}'::jsonb,
  'flag off: no figure at all');
select throws_ok($$select pg_temp.as_member('U-ACC', 'select public.set_commute_counterfactual(''drive_alone'')')$$,
  'PT400', 'invalid_input', 'flag off: no answer is collected');

update public.app_settings set value = 'true' where key = 'features.pricing';

select is(pg_temp.summary('U-DRV'), '{"mine": null, "community": null, "counterfactual": "not_answered"}'::jsonb,
  'no record of its own and too few passengers: not available, never zero');
select is(pg_temp.summary('U-ACC') -> 'mine',
  '{"rides": 1, "on_board_m": 20300, "co2_g": 3738, "litres_ml": 1592, "money_minor": null}'::jsonb,
  'its own figures; no money yet');

select is(pg_temp.as_member('U-ACC', 'select public.set_commute_counterfactual(''drive_alone'')'),
  '{"counterfactual": "drive_alone"}'::jsonb, 'the answer is stored');
select is(pg_temp.summary('U-ACC') ->> 'counterfactual', 'drive_alone', 'and read back');
select throws_ok($$select pg_temp.as_member('U-ACC', 'select public.set_commute_counterfactual(null)')$$,
  'PT400', 'invalid_input', 'no null answer');

-- B1's record again for more bookings, each with its own passenger, this semester unless p_on says otherwise.
create function pg_temp.more(p_passenger text, p_no integer, p_on date default null, p_after integer default 0) returns void
language plpgsql as $$
declare
  v_id constant uuid := ('a3300000-0000-4000-8000-0000000007' || lpad(p_no::text, 2, '0'))::uuid;
begin
  set local session_replication_role = replica;
  insert into public.bookings
  select (jsonb_populate_record(null::public.bookings, to_jsonb(b) || jsonb_build_object('id', v_id,
    'ride_request_id', null, 'status', 'completed', 'pickup_stop_id', null,
    'passenger_id', (select user_id from tests.personas where code = p_passenger)))).*
  from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001';
  insert into public.impact_records
  select (jsonb_populate_record(null::public.impact_records, to_jsonb(r) || jsonb_build_object('booking_id', v_id,
    'created_at', now() + make_interval(mins => p_after), 'occurred_on', coalesce(p_on, (now() at time zone 'Asia/Beirut')::date)))).*
  from public.impact_records as r where r.booking_id = 'a3300000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end;
$$;
update public.impact_records set occurred_on = (now() at time zone 'Asia/Beirut')::date;
select pg_temp.more(c, n::int) from unnest(array['U-REQ', 'U-INV', 'U-PIN']) with ordinality as u (c, n);
select pg_temp.more('U-ACC', 9, private.semester_start((now() at time zone 'Asia/Beirut')::date) - 1);
select is(pg_temp.summary('U-DRV') -> 'community', 'null'::jsonb, 'four passengers this semester: still hidden');
select pg_temp.more('U-UNR', 5);
select is(pg_temp.summary('U-DRV') -> 'community',
  '{"rides": 5, "on_board_m": 101500, "co2_g": 18690, "litres_ml": 7960, "money_minor": null}'::jsonb,
  'five passengers: the totals of this semester, last semester''s ride left out');
select is(pg_temp.summary('U-ACC') -> 'mine' -> 'rides', '2'::jsonb, 'its own figures keep every semester');

-- A later ride never shows on its own: the totals move only when 5 more passengers are in the step (the change
-- between two reads would otherwise be one person's distance and answer).
select pg_temp.more('U-DRV', 6, null, 1);
select is(pg_temp.summary('U-REQ') -> 'community' -> 'rides', '5'::jsonb, 'one more ride: the totals do not move');
select pg_temp.more(c, 10 + n::int, null, 1 + n::int)
from unnest(array['U-BLK', 'U-PAST', 'U-CXL', 'MOD']) with ordinality as u (c, n);
select is(pg_temp.summary('U-REQ') -> 'community',
  '{"rides": 10, "on_board_m": 203000, "co2_g": 37380, "litres_ml": 15920, "money_minor": null}'::jsonb,
  'five more passengers: they appear together');

-- Money is given only once every ride in a figure has a price (B69): a part of it would read as the whole.
update public.impact_records set money_saved_minor = 100 where booking_id = 'a3300000-0000-4000-8000-000000000001';
select is(array[pg_temp.summary('U-ACC') -> 'mine' -> 'money_minor', pg_temp.summary('U-ACC') -> 'community' -> 'money_minor'],
  array['null'::jsonb, 'null'::jsonb], 'some rides without a price: no money figure');

select results_eq($$select sum(rides)::int, sum(on_board_m)::int, sum(co2_g)::int from private.impact_totals$$,
  $$values (11, 223300, 41118)$$, 'the totals view holds every record, by campus and month');
select is(has_table_privilege('authenticated', 'private.impact_totals', 'select'), false, 'members never read the view');
select * from finish();
rollback;
