-- B72 part 2a (design 04 §8, 02 §6.11.7; 05 M15b): a member reads its own impact figures, and stores its answer to
-- "Without CoUSJ, how would you usually make this trip?". Both calls are off with features.pricing. A figure that
-- does not exist is null, never zero: with no real route there is no record (04 §3.7). USJ's totals are not given
-- yet: "community" is null (decisions log, B72-2).

create function public.get_impact_summary() returns jsonb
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

  -- The caller's own seats with a record, as far back as the booking still names it (12 months, 02 §6.11.7). Read here and not through the row policy, which hides a row across a
  -- block (the booking's own policy).
  select pg_catalog.jsonb_build_object('rides', pg_catalog.count(*), 'on_board_m', pg_catalog.sum(r.on_board_m),
      'co2_g', pg_catalog.sum(r.co2_avoided_g), 'litres_ml', pg_catalog.sum(r.litres_avoided_ml), 'money_minor',
      case when pg_catalog.count(*) = pg_catalog.count(r.money_saved_minor) then pg_catalog.sum(r.money_saved_minor) end)
    into v_mine
  from public.impact_records as r
  join public.bookings as b on b.id = r.booking_id
  where b.passenger_id = v_uid
  having pg_catalog.count(*) > 0;

  return pg_catalog.jsonb_build_object('mine', v_mine, 'community', null, 'counterfactual',
    (select p.commute_counterfactual from public.profile_private as p where p.user_id = v_uid));
end;
$$;
revoke all on function public.get_impact_summary() from public, anon, service_role;
grant execute on function public.get_impact_summary() to authenticated;
comment on function public.get_impact_summary() is
  'B72, 05 M15b: the caller''s own impact figures, null where there is none; no USJ totals yet.';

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
