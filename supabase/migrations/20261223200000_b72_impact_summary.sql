-- B72 part 2 (design 04 §8, 02 §6.11.7, §7.1; 05 M15b): the impact totals, what a member reads of them, and its
-- answer to "Without CoUSJ, how would you usually make this trip?". Both calls are off with features.pricing.
-- A figure that does not exist is null, never zero: with no real route there is no record (04 §3.7).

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

-- How far into a semester the community totals go. A live sum would give one ride away: read it, let one trip
-- complete, read it again. So the records are taken in the order they were frozen, and the totals move in steps,
-- each step only once 5 different passengers are in it.
create function private.impact_cutoff(p_since date) returns timestamptz
language plpgsql stable set search_path = ''
as $$
declare
  v_cut timestamptz;
  v_seen uuid[] := '{}';
  v_run record;
begin
  for v_run in
    select r.created_at, pg_catalog.array_agg(b.passenger_id) as passengers
    from public.impact_records as r
    join public.bookings as b on b.id = r.booking_id
    where r.occurred_on >= p_since
    group by r.created_at
    order by r.created_at
  loop
    v_seen := array(select distinct x from pg_catalog.unnest(v_seen || v_run.passengers) as x where x is not null);
    if pg_catalog.cardinality(v_seen) >= 5 then
      v_cut := v_run.created_at;
      v_seen := '{}';
    end if;
  end loop;
  return v_cut;
end;
$$;
revoke all on function private.impact_cutoff(date) from public, anon, authenticated, service_role;

create function public.get_impact_summary() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_since date;
  v_mine jsonb;
  v_community jsonb;
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('pricing') then
    return pg_catalog.jsonb_build_object('mine', null, 'community', null, 'counterfactual', null);
  end if;

  -- The caller's own seats, every semester. Read here and not through the row policy, which hides a row across a
  -- block (the booking's own policy).
  select pg_catalog.jsonb_build_object('rides', pg_catalog.count(*), 'on_board_m', pg_catalog.sum(r.on_board_m),
      'co2_g', pg_catalog.sum(r.co2_avoided_g), 'litres_ml', pg_catalog.sum(r.litres_avoided_ml),
      'money_minor',
        case when pg_catalog.count(*) = pg_catalog.count(r.money_saved_minor) then pg_catalog.sum(r.money_saved_minor) end)
    into v_mine
  from public.impact_records as r
  join public.bookings as b on b.id = r.booking_id
  where b.passenger_id = v_uid
  having pg_catalog.count(*) > 0;

  -- All of USJ this semester, up to the last step (impact_cutoff; 02 §7.1: no group under 5).
  v_since := private.semester_start((pg_catalog.now() at time zone 'Asia/Beirut')::date);
  select pg_catalog.jsonb_build_object('rides', pg_catalog.count(*), 'on_board_m', pg_catalog.sum(r.on_board_m),
      'co2_g', pg_catalog.sum(r.co2_avoided_g), 'litres_ml', pg_catalog.sum(r.litres_avoided_ml),
      'money_minor',
        case when pg_catalog.count(*) = pg_catalog.count(r.money_saved_minor) then pg_catalog.sum(r.money_saved_minor) end)
    into v_community
  from public.impact_records as r
  where r.occurred_on >= v_since and r.created_at <= (select private.impact_cutoff(v_since))
  having pg_catalog.count(*) > 0;

  return pg_catalog.jsonb_build_object('mine', v_mine, 'community', v_community, 'counterfactual',
    (select p.commute_counterfactual from public.profile_private as p where p.user_id = v_uid));
end;
$$;
revoke all on function public.get_impact_summary() from public, anon, service_role;
grant execute on function public.get_impact_summary() to authenticated;
comment on function public.get_impact_summary() is
  'B72, 05 M15b: the caller''s own impact figures and USJ''s totals this semester; null where there is none.';

create function public.set_commute_counterfactual(p_answer text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('pricing') then
    perform private.invalid_input('pricing', 'not_available');
  end if;
  if p_answer is null or not p_answer = any (pg_catalog.enum_range(null::public.commute_counterfactual)::text[]) then
    perform private.invalid_input('answer', 'one_of');
  end if;
  update public.profile_private as p set commute_counterfactual = p_answer::public.commute_counterfactual
  where p.user_id = v_uid and p.commute_counterfactual is distinct from p_answer::public.commute_counterfactual;
  return pg_catalog.jsonb_build_object('counterfactual', p_answer);
end;
$$;
revoke all on function public.set_commute_counterfactual(text) from public, anon, service_role;
grant execute on function public.set_commute_counterfactual(text) to authenticated;
comment on function public.set_commute_counterfactual(text) is
  'B72, 04 §8.1: the caller''s answer to how it would usually make its trip; asked once, editable.';
