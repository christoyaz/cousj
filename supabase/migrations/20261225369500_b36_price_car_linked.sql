-- B36, lane 4's finding (Sat 2 Jan 2027): the price breakdown named the driver's car (make, model, year) to any active
-- member who could see a scheduled trip, while the approved privacy sentence says only people linked to the trip
-- read it (the rule of get_trip_vehicle). The car is now left out (null) for everyone else. The working carries the
-- car's consumption to four decimals, which names the model in the public vehicle list, so for everyone else the
-- breakdown keeps only driver_mode, passengers and unavailable, and the fuel row (an electricity row says the car is
-- electric) goes too: the amount stays. No other function
-- changes.

-- replaces: public.get_trip_price_breakdown 20261225364600
create or replace function public.get_trip_price_breakdown(p_trip_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v jsonb;
  v_linked boolean;
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('pricing') then
    return null;
  end if;
  perform private.rl_hit('get_trip_price_breakdown', v_uid::text,
    (private.setting('limits.price_breakdowns_per_10min') #>> '{}')::integer, interval '10 minutes');
  if not private.price_visible(v_uid, p_trip_id) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  v := private.trip_price(v_uid, p_trip_id);
  -- The driver, and people linked to the trip (get_trip_vehicle's audience), read the car and the working.
  v_linked := exists (select 1 from public.trips as t where t.id = p_trip_id and t.driver_id = v_uid)
    or private.rls_trip_linked(p_trip_id);
  if not v_linked then
    v := jsonb_set(v, '{breakdown}', coalesce((select jsonb_object_agg(e.key, e.value)
      from jsonb_each(v -> 'breakdown') as e where e.key in ('driver_mode', 'passengers', 'unavailable')), '{}'));
  end if;
  -- A rejection is the owner's to know (design review log X1-2): anyone but the driver gets one reason for every
  -- missing amount, so no answer says which it was.
  if v #> '{breakdown,unavailable}' is not null
      and not exists (select 1 from public.trips as t where t.id = p_trip_id and t.driver_id = v_uid) then
    v := jsonb_set(v, '{breakdown,unavailable}', '"not_available"');
  end if;
  return v - 'fuel_price_id' - 'electricity_price_id' || jsonb_build_object(
    'car', (select jsonb_build_object('make', m.make, 'model', m.model, 'year', c.model_year,
        'source', m.consumption_source)
      from public.trips as t
      join public.vehicles as c on c.id = t.vehicle_id
      join public.vehicle_models as m on m.id = c.vehicle_model_id
      where t.id = p_trip_id
        -- Hidden where get_trip_vehicle hides it: a barred driver's car, and a deleted one once the trip is over.
        and (t.driver_id = v_uid or (
          -- Only the people linked to the trip read its car, the audience of get_trip_vehicle; a member who only
          -- looks at a scheduled trip reads the amount and nothing about the car.
          v_linked
          and not exists (select 1 from public.profile_private as pp where pp.user_id = t.driver_id
            and (pp.account_status in ('banned', 'deleting')
              or (pp.account_status = 'suspended' and pp.suspended_until > now())))
          and (c.archived_at is null or t.status in ('scheduled', 'boarding', 'in_progress')
            or (t.status in ('arrived', 'completed')
              and coalesce(t.arrived_at, t.completed_at) >= now() - interval '1 hour'))))
        -- A stopped trip kept its figures: a car changed since is not the one they describe.
        and (t.final_paid_seats is null or (m.l_per_100km is not distinct from t.settle_l_per_100km
          and m.kwh_per_100km is not distinct from t.settle_kwh_per_100km))),
    'fuel', case when v_linked then coalesce(
      (select jsonb_build_object('source', f.source, 'effective_on', f.effective_on)
        from public.fuel_prices as f where f.id = (v ->> 'fuel_price_id')::bigint),
      -- Electricity rows are entered by an admin only.
      (select jsonb_build_object('source', 'admin', 'effective_on', e.period_month)
        from public.electricity_prices as e where e.id = (v ->> 'electricity_price_id')::bigint)) end);
end;
$$;
revoke all on function public.get_trip_price_breakdown(uuid) from public, anon, service_role;
grant execute on function public.get_trip_price_breakdown(uuid) to authenticated;
comment on function public.get_trip_price_breakdown(uuid) is
  'B71 (x3 §4.1): how one trips seat amount was worked out; never the ceiling.';
