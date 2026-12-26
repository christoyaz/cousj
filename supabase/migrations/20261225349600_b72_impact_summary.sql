-- B72 part 2b (design 04 §8, 02 §6.11.7, §7.1; 05 M15b): USJ's Impact totals of this semester, added to get_impact_summary
-- (part 2a holds the member's own figures and its answer). Off with features.pricing. A figure that does not exist is null,
-- never zero: with no real route there is no record (04 §3.7).
--
-- replaces: public.get_impact_summary 20261225349500

create view private.impact_totals as
select r.campus_id, pg_catalog.date_trunc('month', r.occurred_on::timestamp)::date as month,
  pg_catalog.count(*) as rides, pg_catalog.count(distinct r.trip_id) as trips,
  pg_catalog.count(distinct b.passenger_id) as passengers, pg_catalog.sum(r.on_board_m) as on_board_m,
  pg_catalog.sum(r.litres_avoided_ml) as litres_ml, pg_catalog.sum(r.co2_avoided_g) as co2_g,
  case when pg_catalog.count(*) = pg_catalog.count(r.money_saved_minor) then pg_catalog.sum(r.money_saved_minor) end as money_minor,
  pg_catalog.count(*) filter (where r.s_p = 0.5) as not_answered_rides
from public.impact_records as r
join public.bookings as b on b.id = r.booking_id
group by 1, 2;
revoke all on private.impact_totals from public, anon, authenticated, service_role;
comment on view private.impact_totals is
  'B72: by campus and month, with no small-group floor: a reader that shows it must apply one (04 §8.1, 02 §7.1).';

-- The first day of the semester of a Beirut date: 1 September to 31 January, then 1 February to 31 August.
create function private.semester_start(p_on date) returns date
language sql immutable set search_path = ''
as $$
  select pg_catalog.make_date(
    extract(year from p_on)::integer - case when extract(month from p_on) = 1 then 1 else 0 end,
    case when extract(month from p_on) between 2 and 8 then 2 else 9 end, 1)
$$;
revoke all on function private.semester_start(date) from public, anon, authenticated, service_role;

-- The published days (the student, 24 Dec 2026: "the small table with only a semester and a day, no member"). A live sum would
-- give one ride away: read it, let one trip complete, read it again. So the totals move in steps. A member who drove or had a
-- seat on a trip of a step, a cancelled one too, could read that trip's stops and leg distances (trip_stops_select) and can take
-- its rides off the step, so a step closes only once, for each such member, 5 different passengers are in it on trips they were
-- no part of. A step must be
-- stored: worked out again on each read, it would move when a passenger deletes its account (the seat loses its id), and one
-- other person's ride could then show. System only: RLS on, no policy, no grant.
create table private.impact_steps (
  semester date not null constraint impact_steps_semester_chk
    check (extract(day from semester) = 1 and extract(month from semester) in (2, 9)),
  closed_through date not null,
  primary key (semester, closed_through),
  constraint impact_steps_day_chk check (closed_through >= semester)
);
comment on table private.impact_steps is
  'B72, 02 §6.11.7: the Beirut days through which USJ''s Impact totals are published; a semester and a day, nothing else. A day is added only if every member who drove or ever had a booking on a trip of the step has 5 different passengers in it on other trips.';
comment on column private.impact_steps.semester is 'the first day of the semester, 1 September or 1 February';
comment on column private.impact_steps.closed_through is 'the last Beirut day whose frozen records are in the published totals';
alter table private.impact_steps enable row level security;
revoke all on table private.impact_steps from public, anon, authenticated, service_role;

-- The nightly job. A record belongs to the Beirut day it was frozen on (created_at, the clock of job_complete_trips), so a closed
-- day never gains one. The hour of margin lets a run of the trip clock that began before midnight commit first.
create function private.job_close_impact_steps(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_semester constant date := private.semester_start((p_now at time zone 'Asia/Beirut')::date);
  v_day constant date := ((p_now - interval '1 hour') at time zone 'Asia/Beirut')::date - 1;
  v_last date;
  v_rows integer := 0;
  v_error text;
begin
  insert into private.job_runs (job, started_at) values ('impact-steps', pg_catalog.clock_timestamp())
  returning id into v_run;
  begin
    delete from private.impact_steps as s where s.semester < v_semester;
    select pg_catalog.max(s.closed_through) into v_last from private.impact_steps as s where s.semester = v_semester;
    if v_day >= v_semester and (v_last is null or v_day > v_last) and (
      with step as (
        select r.trip_id, b.passenger_id
        from public.impact_records as r
        join public.bookings as b on b.id = r.booking_id
        where r.occurred_on >= v_semester
          and (r.created_at at time zone 'Asia/Beirut')::date <= v_day
          and (v_last is null or (r.created_at at time zone 'Asia/Beirut')::date > v_last)
      ),
      -- Who has read or can read each of those trips' stops: its driver and anyone with a booking on it. Any status: a
      -- seat cancelled later read every stop's leg distances while it was confirmed (private.rls_trip_passenger).
      knows as (
        select t.id as trip_id, t.driver_id as member_id from public.trips as t where t.id in (select s.trip_id from step as s)
        union
        select b.trip_id, b.passenger_id from public.bookings as b
        where b.trip_id in (select s.trip_id from step as s)
      ),
      -- A deleted member's seat has no passenger, so it never counts towards the 5.
      rides as (
        select distinct s.passenger_id, s.trip_id from step as s where s.passenger_id is not null
      ),
      passengers as (
        select x.passenger_id, pg_catalog.count(*) as trips from rides as x group by x.passenger_id
      ),
      -- Per member, the passengers it can take off the step entirely: all their rides are on trips it knows.
      lost as (
        select k.member_id
        from knows as k
        join rides as x on x.trip_id = k.trip_id
        join passengers as p on p.passenger_id = x.passenger_id
        where k.member_id is not null
        group by k.member_id, x.passenger_id, p.trips
        having pg_catalog.count(*) = p.trips
      )
      -- With nobody who knows a trip, this is the plain floor of 5 passengers.
      select (select pg_catalog.count(*) from passengers) - coalesce((
          select pg_catalog.count(*) from lost as l group by l.member_id order by 1 desc limit 1), 0)) >= 5
    then
      insert into private.impact_steps (semester, closed_through) values (v_semester, v_day) on conflict do nothing;
      get diagnostics v_rows = row_count;
    end if;
  exception when others then
    v_rows := 0;
    v_error := 'impact_steps: ' || sqlstate;
  end;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows, error = v_error
  where r.id = v_run;
  return v_rows;
end;
$$;
revoke all on function private.job_close_impact_steps(timestamptz) from public, anon, authenticated, service_role;
comment on function private.job_close_impact_steps(timestamptz) is
  'B72, 03 §6: nightly; closes the next step of USJ''s Impact totals once, for each member who drove or ever had a booking on one of its trips, 5 different passengers are in it on other trips; deletes past semesters'' days.';
select cron.schedule('impact-steps', '25 0 * * *', 'select private.job_close_impact_steps(now())');

-- USJ's totals of the semester of p_now, up to the last closed day; null before the first step.
create function private.impact_community(p_now timestamptz) returns jsonb
language sql stable set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('rides', pg_catalog.count(*), 'on_board_m', pg_catalog.sum(r.on_board_m),
      'co2_g', pg_catalog.sum(r.co2_avoided_g), 'litres_ml', pg_catalog.sum(r.litres_avoided_ml), 'money_minor',
      case when pg_catalog.count(*) = pg_catalog.count(r.money_saved_minor) then pg_catalog.sum(r.money_saved_minor) end)
  from public.impact_records as r
  join (
    select s.semester, pg_catalog.max(s.closed_through) as day from private.impact_steps as s
    where s.semester = private.semester_start((p_now at time zone 'Asia/Beirut')::date)
    group by s.semester) as step
    on r.occurred_on >= step.semester and (r.created_at at time zone 'Asia/Beirut')::date <= step.day
  having pg_catalog.count(*) > 0
$$;
revoke all on function private.impact_community(timestamptz) from public, anon, authenticated, service_role;

-- As 20261225349500 but for the community line.
create or replace function public.get_impact_summary() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_mine jsonb;
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('pricing') then
    return pg_catalog.jsonb_build_object('mine', null, 'community', null, 'counterfactual', null);
  end if;

  -- The caller's own seats with a record, as far back as the booking still names it (12 months, 02 §6.11.7).
  -- Read here and not through the row policy, which hides a row across a block (the booking's own policy).
  select pg_catalog.jsonb_build_object('rides', pg_catalog.count(*), 'on_board_m', pg_catalog.sum(r.on_board_m),
      'co2_g', pg_catalog.sum(r.co2_avoided_g), 'litres_ml', pg_catalog.sum(r.litres_avoided_ml), 'money_minor',
      case when pg_catalog.count(*) = pg_catalog.count(r.money_saved_minor) then pg_catalog.sum(r.money_saved_minor) end)
    into v_mine
  from public.impact_records as r
  join public.bookings as b on b.id = r.booking_id
  where b.passenger_id = v_uid
  having pg_catalog.count(*) > 0;

  return pg_catalog.jsonb_build_object('mine', v_mine, 'community', private.impact_community(pg_catalog.now()),
    'counterfactual',
    (select p.commute_counterfactual from public.profile_private as p where p.user_id = v_uid));
end;
$$;
revoke all on function public.get_impact_summary() from public, anon, service_role;
grant execute on function public.get_impact_summary() to authenticated;
comment on function public.get_impact_summary() is
  'B72, 05 M15b: the caller''s own impact figures and USJ''s totals this semester; null where there is none.';
