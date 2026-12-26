-- B69 part 3, extra X3's fuel price ingest (design 04 §7.7.1 with S0-139; 02 §6.11.3; 06 §9.12; 08 PR-3): the two service
-- calls of the Edge Function fuel-price-fetch, which comes in the next part with its hourly job. svc.ingest_fuel_price takes one IPT table, applies it
-- at once when it passes the hard checks, and else keeps the last price and tells the admins; svc.fuel_fetch_failed
-- does the same for a fetch that gave no table. Nothing calls them yet and features.pricing stays off.

-- 03 §3.20 as amended (B25): staff.fuel_price_failed, like staff.fuel_price_pending. Copied whole from
-- 20261225345600 with the one event added.
-- replaces: private.push_catalogue 20261225345600
create or replace function private.push_catalogue(p_event text) returns jsonb
language sql immutable parallel safe set search_path = ''
as $$
  select case when c.key is null then null
    else jsonb_build_object('push', c.key is not null and c.key <> '', 'generic_key', nullif(c.key, ''),
      'priority', c.priority) end
  from (select p_event as event) as e
  left join (values
    ('request.created', 'push.request', 'high'),
    ('request.accepted', 'push.trip_update', 'high'), ('request.declined', 'push.trip_update', 'high'),
    ('request.expired', 'push.trip_update', 'high'), ('request.cancelled', 'push.trip_update', 'high'),
    ('request.withdrawn', '', 'normal'), ('request.auto_withdrawn', '', 'normal'),
    ('request.needs_funds', 'push.action_needed', 'high'),
    ('invite.created', 'push.invite', 'high'),
    ('invite.accepted', 'push.trip_update', 'normal'), ('invite.declined', 'push.trip_update', 'normal'),
    ('invite.expired', 'push.trip_update', 'normal'),
    ('trip.edited', 'push.trip_update', 'high'), ('trip.route_changed', 'push.trip_update', 'high'),
    ('trip.cancelled', 'push.trip_update', 'high'), ('trip.started', 'push.trip_update', 'high'),
    ('trip.materialised', '', 'normal'), ('series.holiday_skipped', '', 'normal'),
    ('series.conflict_skipped', '', 'normal'),
    ('trip.holiday_prompt', 'push.action_needed', 'normal'),
    ('booking.cancelled_by_passenger', 'push.trip_update', 'high'),
    ('booking.removed_by_driver', 'push.trip_update', 'high'),
    ('booking.cancelled_by_system', 'push.trip_update', 'high'),
    ('booking.renewed', '', 'normal'),
    ('booking.renewal_needs_funds', 'push.action_needed', 'high'),
    ('booking.renewal_skipped', 'push.trip_update', 'normal'), ('series_booking.week_skipped', '', 'normal'),
    ('series_booking.ended', 'push.trip_update', 'normal'),
    ('reminder.t60', 'push.reminder_60', 'high'), ('reminder.t15', 'push.reminder_15', 'high'),
    ('driver.at_pickup', 'push.trip_update', 'high'),
    ('noshow.marked', 'push.action_needed', 'high'), ('driver_no_show.reported', 'push.action_needed', 'high'),
    ('late_arrival.marked', 'push.action_needed', 'high'),
    ('arrival.recorded', 'push.trip_update', 'normal'),
    ('contest.opened', 'push.action_needed', 'high'), ('contest.resolved', 'push.trip_update', 'high'),
    ('message.new', 'push.message', 'normal'),
    ('rating.requested', 'push.rating', 'low'), ('rating.revealed', '', 'normal'),
    ('wallet.topup_completed', 'push.wallet', 'normal'), ('wallet.topup_failed', 'push.wallet', 'normal'),
    ('wallet.released', 'push.wallet', 'normal'), ('wallet.refunded', '', 'normal'),
    ('wallet.release_blocked', 'push.wallet', 'normal'), ('wallet.withdrawal_completed', 'push.wallet', 'normal'),
    ('wallet.withdrawal_failed', 'push.wallet', 'normal'), ('wallet.disabled', 'push.wallet', 'normal'),
    ('moderation.warned', 'push.account', 'high'), ('moderation.suspended', 'push.account', 'high'),
    ('moderation.banned', 'push.account', 'high'), ('moderation.lifted', 'push.account', 'high'),
    ('report.received', '', 'normal'), ('report.closed', '', 'normal'),
    ('export.ready', 'push.account', 'normal'), ('content.removed', 'push.account', 'normal'),
    ('trip.security_cancelled', 'push.trip_update', 'high'),
    ('live.started', '', 'normal'),
    ('vehicle.review_decided', 'push.account', 'normal'),
    ('wallet.hold_created', '', 'normal'),
    ('saved_search.match', 'push.trip_update', 'normal'),
    ('staff.report_new', 'push.staff', 'normal'), ('staff.report_escalated', 'push.staff', 'normal'),
    ('staff.contest_new', 'push.staff', 'normal'), ('staff.admin_granted', 'push.staff', 'normal'),
    ('staff.fuel_price_pending', 'push.staff', 'normal'), ('staff.fuel_price_failed', 'push.staff', 'normal'),
    ('staff.release_blocked', 'push.staff', 'normal'),
    ('staff.wallet_invariants_red', 'push.staff', 'normal'), ('staff.core_invariants_red', 'push.staff', 'normal')
  ) as c (event, key, priority) on c.event = e.event
$$;

-- The two actions, appended to whatever the catalogue holds when this runs, as 20261222610000 does. fuel_price.reject is
-- 06 §17's code; the ingest writes it as the system.
do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "pricing.fuel_auto_approved": {"fields": ["grade", "price_lbp_per_20l", "effective_on"], "reason": false},
      "fuel_price.reject": {"fields": ["check", "effective_on", "ron95", "ron98", "diesel", "raw_sha256"], "reason": true}
    }'::jsonb)::text));
end;
$migration$;

-- 06 §9.12 (S0-139): one alert to each active admin, naming the failed check only; p_key makes it one per event.
create function private.alert_fuel_price(p_check text, p_key text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid;
begin
  for v_admin in
    select distinct r.user_id from public.user_roles as r
    where r.role = 'admin' and private.is_active_member(r.user_id)
    order by r.user_id
  loop
    perform private.emit('staff.fuel_price_failed', v_admin, jsonb_build_object('check', p_check),
      'staff.fuel_price_failed:' || p_key || ':' || v_admin::text);
  end loop;
end;
$$;
revoke all on function private.alert_fuel_price(text, text) from public, anon, authenticated, service_role;

-- 04 §7.7.1 steps 4 to 7: one table of the IPT page, in LBP per 20 L. Returns {outcome, check, new, cited}: 'approved';
-- 'unchanged' (these values for this date are known, whatever was decided); or 'rejected' with the hard check that
-- failed. "new" is false when nothing was written. "cited" is true when a price row or a refusal's audit row names this
-- copy of the page (effective_on, raw_sha256), read under the lock: another run may have written from the same copy, so
-- the caller drops it only when both are false.
-- A rejected table is stored when its rows can be: not when a value is outside the column's CHECK, not when the date is
-- to come (the row would hold the date's only place, unique (grade, effective_on, source), on the day it becomes
-- valid), and not when the date already has another value (an admin's entry corrects it). Its audit row has the values.
create function svc.ingest_fuel_price(
  p_effective_on date, p_ron95 bigint, p_ron98 bigint, p_diesel bigint, p_raw_sha256 text,
  p_now timestamptz default now())
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  -- The one page the price is read from; members see it as the price's source (02 §6.11.3).
  c_url constant text := 'https://www.iptgroup.com.lb/ipt/en/our-stations/fuel-prices';
  c_grades constant public.fuel_grade[] := array['ron95', 'ron98', 'diesel']::public.fuel_grade[];
  v_prices constant bigint[] := array[p_ron95, p_ron98, p_diesel];
  v_new integer[];
  v_cited boolean;
  v_check text;
  v_reason text;
  v_diff jsonb;
  v_audit bigint;
  -- The hash as the trail keeps it: hex often holds 8 digits or more in a run, which private.no_personal_data (08
  -- §13.4) reads as a phone number. Groups of 7, split by ':', hold none.
  v_hash text;
  v_old bigint;
  v_notes text[];
  v_id bigint;
  i integer;
begin
  if p_effective_on is null or p_ron95 is null or p_ron98 is null or p_diesel is null or p_now is null then
    perform private.invalid_input('table', 'required');
  end if;
  if p_raw_sha256 is null or p_raw_sha256 !~ '^[0-9a-f]{64}$' then
    perform private.invalid_input('raw_sha256', 'format');
  end if;
  v_hash := pg_catalog.regexp_replace(p_raw_sha256, '(.{7})(?=.)', '\1:', 'g');
  -- Two runs at once would both see the old price.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public.fuel_prices'));

  v_cited := exists (
      select 1 from public.fuel_prices as f where f.effective_on = p_effective_on and f.raw_sha256 = p_raw_sha256)
    or exists (
      select 1 from private.audit_log as a
      where a.entity = 'fuel_prices' and a.entity_id = 'ipt:' || p_effective_on::text
        and a.action = 'fuel_price.reject' and a.diff ->> 'raw_sha256' = v_hash);

  select coalesce(array_agg(g.n order by g.n), '{}') into v_new
  from generate_subscripts(c_grades, 1) as g (n)
  where not exists (
    select 1 from public.fuel_prices as f
    where f.grade = c_grades[g.n] and f.effective_on = p_effective_on and f.price_lbp_per_20l = v_prices[g.n]
      and (f.source = 'ipt' or f.status = 'approved'));
  if v_new = '{}' then
    return jsonb_build_object('outcome', 'unchanged', 'new', false, 'cited', v_cited);
  end if;

  v_check := case
    when least(p_ron95, p_ron98, p_diesel) < 500000 or greatest(p_ron95, p_ron98, p_diesel) > 10000000
      then 'price_range'
    when p_effective_on > (p_now at time zone 'Asia/Beirut')::date then 'future_date'
    when exists (
      select 1 from public.fuel_prices as f
      where f.grade in (select c_grades[n] from unnest(v_new) as n)
        and f.effective_on = p_effective_on and (f.source = 'ipt' or f.status = 'approved')) then 'date_decided'
    when exists (
      select 1 from public.fuel_prices as f
      where f.grade in (select c_grades[n] from unnest(v_new) as n)
        and f.status = 'approved' and f.effective_on > p_effective_on) then 'not_newer'
    when p_ron98 < p_ron95 then 'ron98_below_ron95'
    when abs(p_diesel - p_ron95) * 2 > p_ron95 then 'diesel_ratio'
  end;

  if v_check is not null then
    v_reason := 'Hard check failed: ' || v_check;
    v_diff := jsonb_build_object('check', v_check, 'effective_on', p_effective_on, 'ron95', p_ron95, 'ron98', p_ron98,
      'diesel', p_diesel);
    if exists (
      select 1 from private.audit_log as a
      where a.entity = 'fuel_prices' and a.entity_id = 'ipt:' || p_effective_on::text
        -- The hash is left out: the same refused values on a page whose other bytes moved are no news.
        and a.action = 'fuel_price.reject' and a.diff - 'raw_sha256' = v_diff) then
      return jsonb_build_object('outcome', 'rejected', 'check', v_check, 'new', false, 'cited', v_cited);
    end if;
    if v_check in ('not_newer', 'ron98_below_ron95', 'diesel_ratio') then
      foreach i in array v_new loop
        insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
          decided_at, reason, fetched_at)
        values (c_grades[i], v_prices[i], p_effective_on, 'ipt', c_url, p_raw_sha256, 'rejected', p_now, v_reason,
          p_now);
      end loop;
    end if;
    v_audit := private.audit(null, 'fuel_price.reject', 'fuel_prices', 'ipt:' || p_effective_on::text,
      v_diff || jsonb_build_object('raw_sha256', v_hash), v_reason);
    perform private.alert_fuel_price(v_check, v_audit::text);
    return jsonb_build_object('outcome', 'rejected', 'check', v_check, 'new', true, 'cited', true);
  end if;

  foreach i in array v_new loop
    select f.price_lbp_per_20l into v_old from public.fuel_prices as f
    where f.grade = c_grades[i] and f.status = 'approved'
    order by f.effective_on desc limit 1;
    -- 04 step 5, the soft checks: notes on the row, they hold nothing back.
    v_notes := array['single_source', 'no_decision_number'];
    if abs(v_prices[i] - v_old) * 20 > v_old then
      v_notes := v_notes || 'delta_gt_5pct'::text;
    end if;
    if c_grades[i] = 'diesel' and abs(p_diesel - p_ron95) * 4 > p_ron95 then
      v_notes := v_notes || 'diesel_gt_25pct'::text;
    end if;
    update public.fuel_prices as f set status = 'superseded'
    where f.grade = c_grades[i] and f.status = 'approved';
    insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, notes,
      status, decided_at, fetched_at)
    values (c_grades[i], v_prices[i], p_effective_on, 'ipt', c_url, p_raw_sha256, v_notes, 'approved', p_now, p_now)
    returning id into v_id;
    perform private.audit(null, 'pricing.fuel_auto_approved', 'fuel_prices', v_id::text,
      jsonb_build_object('grade', c_grades[i], 'price_lbp_per_20l', v_prices[i], 'effective_on', p_effective_on));
  end loop;
  return jsonb_build_object('outcome', 'approved', 'new', true, 'cited', true);
end;
$$;

-- S0-139: a fetch that gave no table (no answer, a page that changed) keeps the last price and alerts the admins once
-- a Beirut day. Each one is a failed run of the job, which ops-health counts. True for the first of the day.
create function svc.fuel_fetch_failed(p_code text, p_now timestamptz default now()) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_day constant date := (p_now at time zone 'Asia/Beirut')::date;
  v_first boolean;
begin
  if p_now is null then
    perform private.invalid_input('now', 'required');
  end if;
  if p_code is null or p_code !~ '^[a-z][a-z_]{0,39}$' then
    perform private.invalid_input('code', 'format');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public.fuel_prices'));
  v_first := not exists (
    select 1 from private.job_runs as r
    where r.job = 'fuel-price-fetch' and r.error like 'fetch: %'
      and r.started_at >= v_day::timestamp at time zone 'Asia/Beirut'
      and r.started_at < (v_day + 1)::timestamp at time zone 'Asia/Beirut');
  insert into private.job_runs (job, started_at, finished_at, rows, error)
  values ('fuel-price-fetch', p_now, p_now, 0, 'fetch: ' || p_code);
  if v_first then
    perform private.alert_fuel_price('fetch', 'fetch:' || v_day::text);
  end if;
  return v_first;
end;
$$;

revoke all on function svc.ingest_fuel_price(date, bigint, bigint, bigint, text, timestamptz)
  from public, anon, authenticated;
revoke all on function svc.fuel_fetch_failed(text, timestamptz) from public, anon, authenticated;
grant execute on function svc.ingest_fuel_price(date, bigint, bigint, bigint, text, timestamptz) to service_role;
grant execute on function svc.fuel_fetch_failed(text, timestamptz) to service_role;
comment on function svc.ingest_fuel_price(date, bigint, bigint, bigint, text, timestamptz) is
  'B69 part 3, 04 §7.7.1, S0-139: one IPT table; applies it when it passes the hard checks, else keeps the last price and alerts the admins. fuel-price-fetch only.';
comment on function svc.fuel_fetch_failed(text, timestamptz) is
  'B69 part 3, S0-139: a fetch that gave no fuel table; one failed run, one alert to the admins a day. fuel-price-fetch only.';
