-- B72: "Your impact" gets its own switch, features.impact, seeded off (the student, Thu 31 Dec 2026): the member's page
-- and the console's Impact USJ block no longer hang on features.pricing, so they can open without seat prices. Money
-- saved is shown only when it could be worked out for every counted ride (energy price and exchange rate). Turning it
-- on waits for published privacy words on the savings, the money and the commute answer, and the student's yes.
-- Forward-only; each function keeps its text but for the switch it reads.
-- replaces: public.get_impact_summary 20261225349600
-- replaces: public.set_commute_counterfactual 20261225349500
-- replaces: public.admin_stats 20261225354700
insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
values ('features.impact', 'false', '{"type":"boolean"}', 'member', true, 'features', 'X3',
  'settings.features.impact.help');

create or replace function public.get_impact_summary() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_mine jsonb;
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('impact') then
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

create or replace function public.set_commute_counterfactual(p_answer text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('impact') then
    perform private.invalid_input('impact', 'not_available');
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

create or replace function public.admin_stats(p_from date, p_to date, p_campus_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_one constant boolean := p_campus_id is not null; -- one campus picked: it shows what its row shows
  -- Every figure a campus has of its own, grouped with those it can be worked out from: who drove or rode, the trips
  -- and seats they did it on, the requests for those trips, the reports about them and the late cancellations (each one
  -- a reliability event too) give each other away.
  v_groups constant jsonb := '[
    ["members.active", "members.active_drivers", "trips.published", "trips.completed", "trips.cancelled_by_driver",
      "trips.cancelled_late", "seats.offered", "seats.booked", "requests.created", "requests.accepted",
      "requests.declined", "requests.expired", "requests.withdrawn", "reports.opened", "reports.closed",
      "reliability.late_cancel"],
    ["reliability.no_show"], ["reliability.late_arrival"],
    ["sanctions.warn"], ["sanctions.suspend"], ["sanctions.ban"]]';
  v_start timestamptz;
  v_end timestamptz;
  v_all jsonb;
  v_out jsonb;
  v_raw jsonb := '{}'; -- by campus code
  v_shown jsonb := '{}'; -- by figure, then campus code
  v_picked text;
  v_group jsonb;
  v_figure text;
  v_path text[];
  v_small boolean;
  v_kept boolean := false; -- the group of the table is kept back
  v_alone boolean; -- with one campus open, its total is that campus
  v_column jsonb;
  v_since date;
  v_impact jsonb; -- null while impact is off
  v_campus record;
  v_campuses jsonb;
begin
  if not private.feature('admin_stats') then
    perform private.invalid_input('admin_stats', 'not_available');
  end if;
  if p_from is null then
    perform private.invalid_input('p_from', 'required');
  end if;
  if p_to is null then
    perform private.invalid_input('p_to', 'required');
  end if;
  -- Infinite or far dates would fail in the arithmetic below with a raw error.
  if p_from not between date '2000-01-01' and date '2999-12-31' then
    perform private.invalid_input('p_from', 'out_of_range');
  end if;
  if p_to not between date '2000-01-01' and date '2999-12-31' or p_to < p_from or p_to - p_from > 365 then
    perform private.invalid_input('p_to', 'out_of_range');
  end if;
  if v_one and not exists (select 1 from public.campuses as c where c.id = p_campus_id) then
    perform private.invalid_input('campus_id', 'unknown');
  end if;
  v_start := p_from::timestamp at time zone 'Asia/Beirut';
  v_end := (p_to + 1)::timestamp at time zone 'Asia/Beirut';

  v_all := private.stats_raw(v_actor, v_start, v_end, null);
  for v_campus in select c.id, c.code from public.campuses as c loop
    v_raw := v_raw || jsonb_build_object(v_campus.code, private.stats_raw(v_actor, v_start, v_end, v_campus.id));
  end loop;
  select c.code into v_picked from public.campuses as c where c.id = p_campus_id;
  v_out := case when v_one then v_raw -> v_picked else v_all end;
  select count(*) < 2 into v_alone from public.campuses as c where c.active;

  -- A hidden cell must not be computable from the totals beside it (06 §9.14). Once any campus has a figure from 1 to
  -- 4, no campus shows any figure of its group, in the table or when picked, zeros included: the total of every campus
  -- then says nothing about one of them. Every campus is looked at, listed or not, so the answer does not move with the
  -- campus picked.
  for v_group in select g.value from jsonb_array_elements(v_groups) as g loop
    select exists (
      select 1 from jsonb_each(v_raw) as k cross join jsonb_array_elements_text(v_group) as f (name)
       where (k.value #>> string_to_array(f.name, '.'))::bigint between 1 and 4) into v_small;
    v_kept := v_kept or (v_small and v_group ? 'trips.published');
    -- Events and sanctions happen on the trips: a campus that showed them would say where the trips are.
    v_small := v_small or v_kept;
    for v_figure in select f.name from jsonb_array_elements_text(v_group) as f (name) loop
      v_path := string_to_array(v_figure, '.');
      select jsonb_object_agg(k.key, case when v_small then '"hidden"'::jsonb else k.value #> v_path end)
        into v_column from jsonb_each(v_raw) as k;
      v_shown := v_shown || jsonb_build_object(v_figure, v_column);
      if v_one then
        v_out := jsonb_set(v_out, v_path, v_column -> v_picked);
      elsif v_small and v_alone then
        v_out := jsonb_set(v_out, v_path, '"hidden"');
      elsif v_path[1] in ('reliability', 'sanctions') then
        -- Breakdowns by kind show <5 on the page of every campus too (06 §9.14).
        v_out := jsonb_set(v_out, v_path, private.small_count((v_out #>> v_path)::bigint));
      end if;
    end loop;
  end loop;

  -- Each late cancelled trip writes one event: at 4 trips the events are at least 4, and "<5" would say exactly 4. The
  -- total is kept back whatever it holds, or "hidden" would say the same. A picked campus is covered by its group.
  if not v_one and (v_all #>> '{trips,cancelled_late}')::bigint = 4 then
    v_out := jsonb_set(v_out, '{reliability,late_cancel}', '"hidden"');
  end if;
  if jsonb_typeof(v_out #> '{reports,opened}') <> 'number' then
    v_out := jsonb_set(v_out, '{reports,median_first_action_h}', 'null');
  end if;
  -- A rate would give away a hidden count.
  if jsonb_typeof(v_out #> '{seats,offered}') <> 'number' or jsonb_typeof(v_out #> '{seats,booked}') <> 'number' then
    v_out := jsonb_set(v_out, '{seats,fill_rate}', 'null');
  end if;
  -- No role split for one campus: beside the split of every account it would give a small role away.
  v_out := jsonb_set(v_out, '{members,by_role}',
    coalesce(case when not v_one then private.role_split(v_out #> '{members,by_role}') end, 'null'::jsonb));

  -- 06 §9.14 "By campus": active ones first, then closed ones that had trips in the period.
  select coalesce(jsonb_agg(jsonb_build_object(
      'campus_id', c.id, 'code', c.code, 'short_name', c.short_name, 'active', c.active,
      'active_members', v_shown #> array['members.active', c.code],
      'active_drivers', v_shown #> array['members.active_drivers', c.code],
      'published', v_shown #> array['trips.published', c.code],
      'completed', v_shown #> array['trips.completed', c.code],
      'cancelled_by_driver', v_shown #> array['trips.cancelled_by_driver', c.code],
      'cancelled_late', v_shown #> array['trips.cancelled_late', c.code],
      'seats_offered', v_shown #> array['seats.offered', c.code],
      'seats_booked', v_shown #> array['seats.booked', c.code],
      'requests_created', v_shown #> array['requests.created', c.code],
      'reports_opened', v_shown #> array['reports.opened', c.code])
    order by c.active desc, c.sort, c.code), '[]'::jsonb)
    into v_campuses
    from public.campuses as c
   where (p_campus_id is null or c.id = p_campus_id)
     and (c.active or (not v_kept and (v_raw #>> array[c.code, 'trips', 'published'])::bigint > 0));

  -- Impact USJ (X3): exactly what the app shows, this semester's published totals; no period or campus changes them,
  -- so two reads can never be subtracted down to one rider (x3-pricing-impact §5.1).
  if private.feature('impact') then
    v_since := private.semester_start((pg_catalog.now() at time zone 'Asia/Beirut')::date);
    select pg_catalog.jsonb_build_object('since', v_since, 'through', pg_catalog.max(s.closed_through),
        'totals', private.impact_community(pg_catalog.now()))
      into v_impact
      from private.impact_steps as s where s.semester = v_since;
  end if;

  return jsonb_build_object('from', p_from, 'to', p_to, 'campus_id', p_campus_id) || v_out
    || jsonb_build_object('by_campus', v_campuses, 'impact', v_impact);
end;
$$;
revoke all on function public.admin_stats(date, date, uuid) from public, anon, service_role;
grant execute on function public.admin_stats(date, date, uuid) to authenticated;
comment on function public.admin_stats(date, date, uuid) is
  'The console Stats numbers for a period (06 §9.14): moderator or admin with MFA; aggregates only, no id, name, e-mail or coordinate; counts from 1 to 4 show <5 in breakdowns and for one campus; reports the caller is a party to are not counted; while features.impact is on, also USJ''s published Impact totals of this semester; not audited.';
