-- B71, extra X3 (docs/design/x3-pricing-impact.md §3.2 and §4.3): the seat cost reads vehicles.review_status. A
-- rejected car gives 0 (`vehicle_rejected`) and lowers the seats already accepted on it; only a waiting car is capped.

-- A category's default model that no review has seen (an archived car at the review's backfill) stays capped.
create function private.car_waits_review(p_status public.vehicle_review_status, p_category_default boolean)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_status = 'pending' or (p_status = 'not_required' and p_category_default)
$$;
revoke all on function private.car_waits_review(public.vehicle_review_status, boolean)
  from public, anon, authenticated, service_role;

-- replaces: private.seat_price 20261225351700
create or replace function private.seat_price(p_trip_id uuid, p_passengers integer, p_at timestamptz default now(),
  p_booking_id uuid default null)
returns table (amount_minor bigint, currency char(3), fuel_price_id bigint, electricity_price_id bigint,
  fx_rate_id bigint, pricing_settings_version integer, breakdown jsonb)
language sql stable security definer set search_path = ''
as $$
  select q.amount_minor, q.currency, q.fuel_price_id, q.electricity_price_id, q.fx_rate_id, q.pricing_settings_version,
    case when v.review_status = 'rejected' and q.breakdown ->> 'unavailable' = 'no_vehicle'
      then q.breakdown || jsonb_build_object('unavailable', 'vehicle_rejected') else q.breakdown end
  from public.trips as t
  left join public.vehicles as v on v.id = t.vehicle_id
  left join public.vehicle_models as m on m.id = v.vehicle_model_id
  left join public.bookings as b on b.id = p_booking_id and b.trip_id = t.id
  -- A trip that has stopped reads the car figures kept at that moment, never the car (x3 §3.3).
  cross join lateral private.seat_price_for(t.base_distance_m,
    case when t.final_paid_seats is not null then t.settle_l_per_100km
      when v.review_status is distinct from 'rejected' then m.l_per_100km end,
    case when t.final_paid_seats is not null then t.settle_kwh_per_100km
      when v.review_status is distinct from 'rejected' then m.kwh_per_100km end,
    case when t.final_paid_seats is null then private.car_waits_review(v.review_status, m.is_category_default)
      else t.settle_pending_review end,
    t.peak_applied, t.price_mode, t.price_cap_minor, p_passengers, coalesce(b.confirmed_at, p_at),
    b.pricing_settings_version, b.fuel_price_id, b.electricity_price_id, b.fx_rate_id) as q
  where t.id = p_trip_id and (p_booking_id is null or b.id is not null)
$$;
revoke all on function private.seat_price(uuid, integer, timestamptz, uuid) from public, anon, authenticated, service_role;

-- A rejected car's figures are not kept, so its trip settles at 0.
-- replaces: private.freeze_trip_price 20261225351700
create or replace function private.freeze_trip_price(p_trip_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.trips;
begin
  select * into v from public.trips as t where t.id = p_trip_id for no key update;
  if not found or v.final_paid_seats > 0 then
    return;
  end if;
  if v.final_paid_seats is null then
    update public.trips as t set (settle_l_per_100km, settle_kwh_per_100km, settle_pending_review) = (
      select case when c.review_status is distinct from 'rejected' then m.l_per_100km end,
        case when c.review_status is distinct from 'rejected' then m.kwh_per_100km end,
        private.car_waits_review(c.review_status, m.is_category_default)
      from (select 1) as one
      left join public.vehicles as c on c.id = t.vehicle_id
      left join public.vehicle_models as m on m.id = c.vehicle_model_id)
    where t.id = p_trip_id;
  end if;
  update public.bookings as b set price_counted = true
  where b.trip_id = p_trip_id and b.status in ('completed', 'no_show', 'disputed');
  update public.trips as t set final_paid_seats = (select count(*) from public.bookings as b
    where b.trip_id = p_trip_id and b.price_counted)
  where t.id = p_trip_id;
end;
$$;
revoke all on function private.freeze_trip_price(uuid) from public, anon, authenticated, service_role;

-- A trip that shares its cost needs a car that was not rejected.
-- replaces: private.publish_price_mode 20261225350600
create or replace function private.publish_price_mode(p_mode text, p_cap_minor bigint, p_vehicle_id uuid)
returns public.price_mode
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_mode constant text := coalesce(p_mode, 'auto');
  v_rules public.pricing_settings;
begin
  if not private.feature('pricing') then
    if v_mode <> 'auto' then
      perform private.invalid_input('price_mode', 'not_available');
    end if;
    if p_cap_minor is not null then
      perform private.invalid_input('price_cap_minor', 'not_available');
    end if;
    return 'auto';
  end if;
  if v_mode not in ('auto', 'lowered', 'free') then
    perform private.invalid_input('price_mode', 'allowed');
  end if;
  if (v_mode = 'lowered') <> (p_cap_minor is not null) then
    perform private.invalid_input('price_cap_minor', 'price_mode');
  end if;
  if v_mode = 'lowered' then
    select * into v_rules from public.pricing_settings as s
    where s.effective_from <= now() order by s.version desc limit 1;
    if p_cap_minor < v_rules.min_seat_minor then
      perform private.invalid_input('price_cap_minor', 'below_minimum');
    end if;
    if p_cap_minor % v_rules.rounding_step_minor <> 0 then
      perform private.invalid_input('price_cap_minor', 'step');
    end if;
  end if;
  if v_mode <> 'free' and (p_vehicle_id is null or exists (select 1 from public.vehicles as v
      where v.id = p_vehicle_id and v.review_status = 'rejected')) then
    raise exception using errcode = 'PT403', message = 'vehicle_required', hint = 'errors.vehicle_required';
  end if;
  return v_mode::public.price_mode;
end;
$$;
revoke all on function private.publish_price_mode(text, bigint, uuid) from public, anon, authenticated, service_role;

-- replaces: public.preview_seat_share 20261225356600
create or replace function public.preview_seat_share(p_route_quote_id uuid, p_vehicle_id uuid, p_departure_at timestamptz)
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
  select q.amount_minor, q.currency, q.fx_rate_id,
    case when c.review_status = 'rejected' and q.breakdown ->> 'unavailable' = 'no_vehicle'
      then q.breakdown || jsonb_build_object('unavailable', 'vehicle_rejected') else q.breakdown end as breakdown
  into v_q
  from (select 1) as one
  left join public.vehicles as c on c.id = p_vehicle_id
  left join public.vehicle_models as m on m.id = c.vehicle_model_id
  cross join lateral private.seat_price_for(v_quote.base_distance_m,
    case when c.review_status is distinct from 'rejected' then m.l_per_100km end,
    case when c.review_status is distinct from 'rejected' then m.kwh_per_100km end,
    private.car_waits_review(c.review_status, m.is_category_default), private.peak_applies(extensions.st_setsrid(extensions.st_makepoint((v_home ->> 0)::float8,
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

-- replaces: public.get_trip_price_breakdown 20261225356600
create or replace function public.get_trip_price_breakdown(p_trip_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v jsonb;
  v_hide boolean;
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
  -- A rejection is the owner's to know (design review log X1-2): anyone else reads it as a missing car.
  v_hide := coalesce(v #>> '{breakdown,unavailable}' = 'vehicle_rejected', false)
    and not exists (select 1 from public.trips as t where t.id = p_trip_id and t.driver_id = v_uid);
  if v_hide then
    v := jsonb_set(v, '{breakdown,unavailable}', '"no_vehicle"');
  end if;
  return v - 'fuel_price_id' - 'electricity_price_id' || jsonb_build_object(
    'car', (select jsonb_build_object('make', m.make, 'model', m.model, 'year', c.model_year,
        'source', m.consumption_source)
      from public.trips as t
      join public.vehicles as c on c.id = t.vehicle_id
      join public.vehicle_models as m on m.id = c.vehicle_model_id
      where t.id = p_trip_id and not v_hide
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

-- x3 §4.3: the seats accepted on a rejected car follow, and a lock only goes down (a later approval does not raise it).
create function private.vehicles_rejected_reprice() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Ascending id order (03 §1.8), as the arrival and the edit take them.
  perform 1 from public.bookings as b join public.trips as t on t.id = b.trip_id
  where t.vehicle_id = new.id and t.price_mode <> 'free' and t.status in ('scheduled', 'boarding', 'in_progress')
    and b.status in ('confirmed', 'boarded') and coalesce(b.price_locked_minor, 0) > 0
  order by b.id for no key update of b;
  update public.bookings as b set price_locked_minor = 0
  from public.trips as t
  where t.id = b.trip_id and t.vehicle_id = new.id and t.price_mode <> 'free'
    and t.status in ('scheduled', 'boarding', 'in_progress') and b.status in ('confirmed', 'boarded')
    and coalesce(b.price_locked_minor, 0) > 0;
  return null;
end;
$$;
revoke all on function private.vehicles_rejected_reprice() from public, anon, authenticated, service_role;
create trigger vehicles_rejected_reprice after update of review_status on public.vehicles
  for each row when (new.review_status = 'rejected' and old.review_status is distinct from 'rejected')
  execute function private.vehicles_rejected_reprice();
