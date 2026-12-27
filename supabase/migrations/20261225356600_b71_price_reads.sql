-- B71, extra X3 (docs/design/x3-pricing-impact.md §4.1): the member reads of a seat's cost share. Two calls instead of
-- re-creating search_trips, get_trip and list_my_trips, and the preview before publishing. Every amount is worked out
-- here; a client sends no amount and no consumption. With features.pricing off each answers nothing. Expand only.

insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
select r.key, r.value::jsonb, '{"type":"integer","minimum":1,"maximum":1000000}'::jsonb, 'staff', true, 'limits',
  'X3', 'settings.' || r.key || '.help'
from (values
  ('limits.price_reads_per_10min', '120'),
  ('limits.price_breakdowns_per_10min', '60'),
  ('limits.price_previews_per_10min', '60')
) as r (key, value);

-- May the caller read this trip's amount: the driver; else, with no block between them, a member with a seat or a
-- live request on it, or any member while it is a scheduled trip still to leave.
create function private.price_visible(p_uid uuid, p_trip_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.trips as t
    where t.id = p_trip_id
      and (t.driver_id = p_uid
        or (not private.is_blocked_between(p_uid, t.driver_id)
          and ((t.status = 'scheduled' and t.departure_at > now() and private.is_active_member(t.driver_id))
            or exists (select 1 from public.bookings as b where b.trip_id = t.id and b.passenger_id = p_uid
              and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed'))
            or exists (select 1 from public.ride_requests as r where r.trip_id = t.id and r.passenger_id = p_uid
              and r.status = 'pending' and r.expires_at > now())))))
$$;
revoke all on function private.price_visible(uuid, uuid) from public, anon, authenticated, service_role;

-- One trip's amount as this caller reads it: the roster it is priced for, the caller's own seat or request, and the
-- quote. A seat holder's quote uses their booking's rows (x3 §3.2).
create function private.trip_price(p_uid uuid, p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_t public.trips;
  v_seat public.bookings;
  v_q record;
  v_active integer;
  v_n integer;
  v_seen bigint;
  v_amount bigint;
begin
  select * into v_t from public.trips as t where t.id = p_trip_id;
  select * into v_seat from public.bookings as b
  where b.trip_id = p_trip_id and b.passenger_id = p_uid
    and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
  order by b.confirmed_at desc limit 1;
  -- Before the divisor is frozen, the driver and a seat holder count who will divide at the end: a rider already set
  -- down or marked stays in (the settlement's own count). Anyone else counts the seats still held.
  select count(*) into v_active from public.bookings as b
  where b.trip_id = p_trip_id and (b.status in ('confirmed', 'boarded')
    or ((v_t.driver_id = p_uid or v_seat.id is not null) and b.status in ('completed', 'no_show', 'disputed')));
  v_n := case
    when v_t.final_paid_seats is not null then greatest(v_t.final_paid_seats, 1)
    when v_t.driver_id = p_uid or v_seat.id is not null then greatest(v_active, 1)
    else v_active + 1
  end;
  -- A stopped trip is read from its settled seats' rows, so the driver's figure does not drift with later tables.
  select * into v_q from private.seat_price(p_trip_id, v_n, now(), coalesce(v_seat.id,
    case when v_t.driver_id = p_uid and v_t.final_paid_seats is not null then
      (select b.id from public.bookings as b where b.trip_id = p_trip_id and b.price_final_minor is not null
       order by b.id limit 1) end));
  if v_seat.id is null then
    select r.price_seen_minor into v_seen from public.ride_requests as r
    where r.trip_id = p_trip_id and r.passenger_id = p_uid and r.status = 'pending' and r.expires_at > now()
    order by r.created_at desc limit 1;
  end if;
  -- A seat holder is never shown more than they can be charged: their lock caps it (x3 §3.2); no lock is free.
  -- A rider whose driver did not come is charged nothing (x3 §3.3).
  v_amount := coalesce(v_seat.price_final_minor,
    case when v_seat.status = 'driver_no_show' then 0 when v_seat.id is null then v_q.amount_minor
      else least(coalesce(v_seat.price_locked_minor, 0), v_q.amount_minor) end);
  return jsonb_build_object(
    'trip_id', p_trip_id,
    'state', case when v_q.breakdown ? 'unavailable' then 'unavailable' when v_amount = 0 then 'free' else 'priced' end,
    'per_seat_minor', v_amount,
    'per_seat_lbp', private.lbp_of(v_amount, v_q.fx_rate_id),
    'currency', v_q.currency,
    'my_locked_minor', coalesce(v_seat.price_locked_minor, v_seen),
    'my_final_minor', v_seat.price_final_minor,
    'breakdown', v_q.breakdown,
    'fuel_price_id', v_q.fuel_price_id,
    'electricity_price_id', v_q.electricity_price_id);
end;
$$;

-- US cents at the quote's rate, in LBP, down to 1,000. Null with no rate (a free or unavailable amount).
create function private.lbp_of(p_amount_minor bigint, p_fx_rate_id bigint) returns bigint
language sql stable security definer set search_path = ''
as $$
  select case when p_amount_minor = 0 then 0
    else (select div(p_amount_minor * x.rate_lbp_per_usd, 100000)::bigint * 1000
      from public.fx_rates as x where x.id = p_fx_rate_id) end
$$;
revoke all on function private.lbp_of(bigint, bigint) from public, anon, authenticated, service_role;
revoke all on function private.trip_price(uuid, uuid) from public, anon, authenticated, service_role;

create function public.get_trip_prices(p_trip_ids uuid[]) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  perform private.assert_active_member(v_uid);
  if p_trip_ids is null then
    perform private.invalid_input('p_trip_ids', 'required');
  end if;
  if cardinality(p_trip_ids) > 50 then
    perform private.invalid_input('p_trip_ids', 'max');
  end if;
  if not private.feature('pricing') then
    return '[]'::jsonb;
  end if;
  perform private.rl_hit('get_trip_prices', v_uid::text,
    (private.setting('limits.price_reads_per_10min') #>> '{}')::integer, interval '10 minutes');
  return coalesce((
    select jsonb_agg(private.trip_price(v_uid, i.id) - 'breakdown' - 'fuel_price_id' - 'electricity_price_id'
      - 'currency')
    from (select distinct u.id from unnest(p_trip_ids) as u (id)) as i
    where private.price_visible(v_uid, i.id)), '[]');
end;
$$;
revoke all on function public.get_trip_prices(uuid[]) from public, anon, service_role;
grant execute on function public.get_trip_prices(uuid[]) to authenticated;
comment on function public.get_trip_prices(uuid[]) is
  'B71 (x3 §4.1): the seat amounts of up to 50 trips the caller may see; nothing while features.pricing is off.';

create function public.get_trip_price_breakdown(p_trip_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v jsonb;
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
  return v - 'fuel_price_id' - 'electricity_price_id' || jsonb_build_object(
    'car', (select jsonb_build_object('make', m.make, 'model', m.model, 'year', c.model_year,
        'source', m.consumption_source)
      from public.trips as t
      join public.vehicles as c on c.id = t.vehicle_id
      join public.vehicle_models as m on m.id = c.vehicle_model_id
      where t.id = p_trip_id
        -- Hidden where get_trip_vehicle hides it: a barred driver's car, and a deleted one once the trip is over.
        and (t.driver_id = v_uid or (
          not exists (select 1 from public.profile_private as pp where pp.user_id = t.driver_id
            and (pp.account_status in ('banned', 'deleting')
              or (pp.account_status = 'suspended' and pp.suspended_until > now())))
          and (c.archived_at is null or t.status in ('scheduled', 'boarding', 'in_progress')
            or (t.status in ('arrived', 'completed')
              and coalesce(t.arrived_at, t.completed_at) >= now() - interval '1 hour'))))
        -- A stopped trip kept its figures: a car changed since is not the one they describe.
        and (t.final_paid_seats is null or (m.l_per_100km is not distinct from t.settle_l_per_100km
          and m.kwh_per_100km is not distinct from t.settle_kwh_per_100km))),
    'fuel', coalesce(
      (select jsonb_build_object('source', f.source, 'effective_on', f.effective_on)
        from public.fuel_prices as f where f.id = (v ->> 'fuel_price_id')::bigint),
      -- Electricity rows are entered by an admin only.
      (select jsonb_build_object('source', 'admin', 'effective_on', e.period_month)
        from public.electricity_prices as e where e.id = (v ->> 'electricity_price_id')::bigint)));
end;
$$;
revoke all on function public.get_trip_price_breakdown(uuid) from public, anon, service_role;
grant execute on function public.get_trip_price_breakdown(uuid) to authenticated;
comment on function public.get_trip_price_breakdown(uuid) is
  'B71 (x3 §4.1): how one trips seat amount was worked out; never the ceiling.';

-- M19 before publishing: the caller's own publish quote and own car, for one rider. Peak follows the departure.
create function public.preview_seat_share(p_route_quote_id uuid, p_vehicle_id uuid, p_departure_at timestamptz)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_quote private.route_quotes;
  v_campus uuid;
  v_home jsonb;
  v_q record;
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('pricing') then
    return null;
  end if;
  if p_departure_at is null then
    perform private.invalid_input('p_departure_at', 'required');
  end if;
  -- The peak rule walks the days up to the departure: an unbounded one would never end.
  if not isfinite(p_departure_at) or p_departure_at not between now() - interval '1 day' and now() + interval '1 year' then
    perform private.invalid_input('p_departure_at', 'out_of_range');
  end if;
  perform private.rl_hit('preview_seat_share', v_uid::text,
    (private.setting('limits.price_previews_per_10min') #>> '{}')::integer, interval '10 minutes');
  select * into v_quote from private.route_quotes as q
  where q.id = p_route_quote_id and q.mode = 'publish' and q.requested_by = v_uid;
  if not found then
    perform private.invalid_input('p_route_quote_id', 'quote_unknown');
  end if;
  if now() >= v_quote.expires_at then
    raise exception using errcode = 'PT409', message = 'quote_expired',
      detail = json_build_object('field', 'p_route_quote_id')::text, hint = 'errors.quote_expired';
  end if;
  if p_vehicle_id is not null then
    perform private.assert_own_car(v_uid, p_vehicle_id);
  end if;
  -- One end of the quote is a campus; the other is the home pin (B15).
  select c.id, v_quote.stops -> e.home -> 'point' into v_campus, v_home
  from public.campuses as c
  cross join (values (0, -1), (-1, 0)) as e (home, campus)
  where extensions.st_distance(c.location, extensions.st_setsrid(extensions.st_makepoint(
    (v_quote.stops -> e.campus -> 'point' ->> 0)::float8, (v_quote.stops -> e.campus -> 'point' ->> 1)::float8),
    4326)::extensions.geography) <= 1
  -- A home pin can sit on another campus: a to-campus quote carries the campus arrival time (B15).
  order by (v_quote.campus_eta_at is not null) = (e.campus = -1) desc, c.id
  limit 1;
  if v_campus is null then
    perform private.invalid_input('p_route_quote_id', 'quote_mismatch');
  end if;
  select q.* into v_q
  from (select 1) as one
  left join public.vehicles as c on c.id = p_vehicle_id
  left join public.vehicle_models as m on m.id = c.vehicle_model_id
  cross join lateral private.seat_price_for(v_quote.base_distance_m, m.l_per_100km, m.kwh_per_100km,
    m.is_category_default, private.peak_applies(extensions.st_setsrid(extensions.st_makepoint((v_home ->> 0)::float8,
      (v_home ->> 1)::float8), 4326)::extensions.geography, v_campus, p_departure_at, v_quote.base_duration_s),
    'auto', null, 1, now()) as q;
  return jsonb_build_object(
    'state', case when v_q.breakdown ? 'unavailable' then 'unavailable' when v_q.amount_minor = 0 then 'free'
      else 'priced' end,
    'per_seat_minor', v_q.amount_minor,
    'per_seat_lbp', private.lbp_of(v_q.amount_minor, v_q.fx_rate_id),
    'currency', v_q.currency,
    'breakdown', v_q.breakdown);
end;
$$;
revoke all on function public.preview_seat_share(uuid, uuid, timestamptz) from public, anon, service_role;
grant execute on function public.preview_seat_share(uuid, uuid, timestamptz) to authenticated;
comment on function public.preview_seat_share(uuid, uuid, timestamptz) is
  'B71 (x3 §4.1): the amount for one rider before publishing, from the callers own quote and car.';
