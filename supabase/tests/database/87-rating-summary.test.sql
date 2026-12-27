-- B76 part 1 (design 05 M49; 02 §6.8.1 counting rule): get_my_rating_summary, the caller's own average, tag counts
-- and reliability counts, behind features.ratings. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(18);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.summary(p_code text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  select public.get_my_rating_summary() into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v;
end;
$$;
-- A mark on the p_n-th fixture trip, p_ago old.
create function pg_temp.mark(p_code text, p_role text, p_kind text, p_n int, p_status text, p_ago interval default '1 day',
  p_booking uuid default null) returns void
language sql as $$
  insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, minutes_late, created_at)
  select pg_temp.uid(p_code), p_role::public.trip_role, p_kind::public.reliability_kind,
    (select t.id from public.trips as t order by t.id offset p_n limit 1), p_booking, p_status::public.reliability_status,
    case when p_kind = 'late_arrival' then 9 end, now() - p_ago
$$;

delete from public.ratings;
delete from public.disputes;
delete from public.reliability_events;

select ok(pg_temp.summary('U-DRV') is null, 'flag off: no summary');
update public.app_settings set value = 'true' where key = 'features.ratings';

select is(pg_temp.summary('U-DRV'), jsonb_build_object('average', null, 'count', 0, 'min_for_average', 3,
  'tags', '{}'::jsonb, 'reliability', '{"late_cancellations": 0, "no_shows": 0, "late_arrivals": 0}'::jsonb),
  'a member with nothing yet');

insert into public.ratings (ratee_id, ratee_role, stars, tags, window_closes_at, revealed_at)
select pg_temp.uid('U-DRV'), 'driver'::public.trip_role, 4, array['punctual', 'friendly']::public.rating_tag[], now(),
  now() - interval '3 hours'
union all select pg_temp.uid('U-DRV'), 'driver', 5, array['punctual']::public.rating_tag[], now(),
  now() - interval '2 hours'
union all select pg_temp.uid('U-DRV'), 'driver', 1, array['clean_car']::public.rating_tag[], now(), null;
select private.refresh_rating(pg_temp.uid('U-DRV'));

select is(pg_temp.summary('U-DRV') ->> 'count', '2', 'the revealed ratings count');
select ok(pg_temp.summary('U-DRV') -> 'average' = 'null'::jsonb, 'no average before the third');
select is(pg_temp.summary('U-DRV') -> 'tags', '{}'::jsonb,
  'no tags before the third: one rating''s tags would be that rating');

insert into public.ratings (ratee_id, ratee_role, stars, tags, window_closes_at, revealed_at)
values (pg_temp.uid('U-DRV'), 'driver', 3, array['friendly']::public.rating_tag[], now(), now() - interval '1 hour');
select private.refresh_rating(pg_temp.uid('U-DRV'));
select is(pg_temp.summary('U-DRV') ->> 'average', '4.00', 'the average from the third');
select is(pg_temp.summary('U-DRV') -> 'tags', '{"punctual": 2, "friendly": 2}'::jsonb, 'a hidden rating adds no tag');

-- A fourth moves the count alone: had the average or a tag moved with it, the difference would be that rating.
insert into public.ratings (id, ratee_id, ratee_role, stars, tags, window_closes_at, revealed_at)
values ('00000000-0000-4000-8000-000000000001', pg_temp.uid('U-DRV'), 'driver', 1,
  array['clean_car']::public.rating_tag[], now(), now());
select private.refresh_rating(pg_temp.uid('U-DRV'));
select is(pg_temp.summary('U-DRV') ->> 'count', '4', 'the fourth is counted');
select is((pg_temp.summary('U-DRV') -> 'average')::text || ' ' || (pg_temp.summary('U-DRV') -> 'tags')::text,
  '4.00 ' || '{"punctual": 2, "friendly": 2}'::jsonb::text, 'and changes no average and no tag');
select is(private.export_data(pg_temp.uid('U-DRV')) -> 'ratings' -> 'received', '{"count": 4, "average": 4.00}'::jsonb,
  'the export says the same');
-- After 12 months the retention job sets the reveal times to the epoch, so they no longer say which came first.
update public.ratings set revealed_at = 'epoch' where revealed_at is not null;
select is(pg_temp.summary('U-DRV') -> 'tags', '{"punctual": 2, "friendly": 2}'::jsonb,
  'the grouped tags are kept, not worked out again');

-- Drivers count trips, passengers count rows; only confirmed marks inside reliability.window.
select pg_temp.mark('U-DRV', 'driver', 'no_show', 0, 'confirmed', '1 day', 'a3300000-0000-4000-8000-000000000001');
select pg_temp.mark('U-DRV', 'driver', 'no_show', 0, 'confirmed', '1 day', 'a3300000-0000-4000-8000-000000000002');
select pg_temp.mark('U-DRV', 'driver', 'late_cancel', 1, 'confirmed');
select pg_temp.mark('U-DRV', 'driver', 'late_cancel', 1, 'confirmed', '1 day', 'a3300000-0000-4000-8000-000000000001');
select pg_temp.mark('U-DRV', 'driver', 'late_arrival', 1, 'confirmed');
select pg_temp.mark('U-DRV', 'driver', 'late_cancel', 0, 'pending');
select pg_temp.mark('U-DRV', 'driver', 'late_cancel', 0, 'voided', '1 day',
  'a3300000-0000-4000-8000-000000000001');
select pg_temp.mark('U-DRV', 'driver', 'late_cancel', 0, 'confirmed', '13 months',
  'a3300000-0000-4000-8000-000000000002');
select pg_temp.mark('U-DRV', 'driver', 'late_arrival', 0, 'disputed');
select is(pg_temp.summary('U-DRV') -> 'reliability',
  '{"late_cancellations": 1, "no_shows": 1, "late_arrivals": 1}'::jsonb, 'one missed trip is one no-show');
select pg_temp.mark('U-ACC', 'passenger', 'no_show', 0, 'confirmed', '1 day', 'a3300000-0000-4000-8000-000000000001');
select pg_temp.mark('U-ACC', 'passenger', 'no_show', 0, 'confirmed', '1 day', 'a3300000-0000-4000-8000-000000000002');
select pg_temp.mark('U-ACC', 'passenger', 'late_cancel', 0, 'confirmed', '1 day', 'a3300000-0000-4000-8000-000000000001');
select pg_temp.mark('U-ACC', 'passenger', 'late_cancel', 0, 'confirmed', '1 day', 'a3300000-0000-4000-8000-000000000002');
select pg_temp.mark('U-ACC', 'passenger', 'late_arrival', 0, 'confirmed', '1 day', 'a3300000-0000-4000-8000-000000000001');
select is(pg_temp.summary('U-ACC') -> 'reliability',
  '{"late_cancellations": 2, "no_shows": 2, "late_arrivals": 1}'::jsonb, 'a passenger''s marks count one each');
select is(pg_temp.summary('U-ACC') ->> 'count', '0', 'another member''s ratings are not mine');
select is(pg_temp.summary('U-ACC') -> 'tags', '{}'::jsonb, 'nor are their tags');

select ok(not has_function_privilege('authenticated', 'private.reliability_counts(uuid, timestamptz)', 'execute'),
  'no member counts another member''s marks');
select ok(not has_function_privilege('anon', 'public.get_my_rating_summary()', 'execute'), 'not for anon');

-- The window is Beirut calendar months whatever the session zone is: 12 months before 12:00 on 28 March 2027 (summer
-- time) is 12:00 on 28 March 2026 (winter), 10:00 UTC, so a mark of 09:30 UTC that day is out.
select set_config('timezone', 'UTC', true);
select pg_temp.mark('U-REQ', 'passenger', 'no_show', 0, 'confirmed');
update public.reliability_events set created_at = '2026-03-28 09:30+00' where user_id = pg_temp.uid('U-REQ');
select is(private.reliability_counts(pg_temp.uid('U-REQ'), '2027-03-28 09:00+00') ->> 'no_shows', '0',
  'the window starts by the Beirut calendar, not the session''s');

select * from finish();
rollback;
