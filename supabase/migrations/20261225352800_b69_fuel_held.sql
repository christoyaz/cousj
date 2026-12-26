-- B69, extra X3: a fetched table that jumps past the bound waits for an admin, who approves or rejects it on C12
-- (x3-pricing-impact §2.1 and §2.2; 06 §9.12). The C12 reads come with it. Forward-only.
--
-- replaces: svc.ingest_fuel_price 20261225350100

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "fuel_price.hold": {"fields": ["effective_on", "ron95", "ron98", "diesel", "raw_sha256"], "reason": false},
      "fuel_price.approve": {"fields": ["effective_on"], "reason": true},
      "fuel_price.reject": {"fields": ["check", "effective_on", "ron95", "ron98", "diesel", "raw_sha256"], "reason": true}
    }'::jsonb)::text));
end;
$migration$;

create or replace function svc.ingest_fuel_price(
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
  -- The page gave a table: the console's "last good fetch" (x3-pricing-impact §2.1). Its own job name, so that it
  -- is not read as the hourly wake's run.
  insert into private.job_runs (job, started_at, finished_at, rows)
  values ('fuel-price-read', p_now, p_now, 1);
  if v_new = '{}' then
    return jsonb_build_object('outcome', 'unchanged', 'new', false, 'cited', v_cited);
  end if;

  v_check := private.fuel_price_check(p_effective_on, p_ron95, p_ron98, p_diesel,
    (p_now at time zone 'Asia/Beirut')::date);
  -- The two date rules are the reader's alone, and come before the comparisons between grades.
  if v_check is null or v_check not in ('price_range', 'future_date') then
    v_check := case
      when exists (
        select 1 from public.fuel_prices as f
        where f.grade in (select c_grades[n] from unnest(v_new) as n)
          and f.effective_on = p_effective_on and (f.source = 'ipt' or f.status = 'approved')) then 'date_decided'
      when exists (
        select 1 from public.fuel_prices as f
        where f.grade in (select c_grades[n] from unnest(v_new) as n)
          and f.status = 'approved' and f.effective_on > p_effective_on) then 'not_newer'
      else v_check
    end;
  end if;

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

  -- x3-pricing-impact §2.1, S0-139: a change of more than 20 % on any grade against the price in force is not
  -- applied. The table waits, pending, for an admin; the last price stays. A first price has nothing to compare with.
  if exists (
    select 1 from generate_subscripts(c_grades, 1) as g (n)
    cross join lateral (
      select f.price_lbp_per_20l as old from public.fuel_prices as f
      where f.grade = c_grades[g.n] and f.status = 'approved'
      order by f.effective_on desc, f.decided_at desc, f.id desc limit 1) as last
    where abs(v_prices[g.n] - last.old) * 5 > last.old) then
    foreach i in array v_new loop
      select f.price_lbp_per_20l into v_old from public.fuel_prices as f
      where f.grade = c_grades[i] and f.status = 'approved'
      order by f.effective_on desc, f.decided_at desc, f.id desc limit 1;
      -- The soft notes are each grade's own, as below; the row says why it waits.
      v_notes := array['single_source', 'no_decision_number'];
      if abs(v_prices[i] - v_old) * 20 > v_old then
        v_notes := v_notes || 'delta_gt_5pct'::text;
      end if;
      if c_grades[i] = 'diesel' and abs(p_diesel - p_ron95) * 4 > p_ron95 then
        v_notes := v_notes || 'diesel_gt_25pct'::text;
      end if;
      insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, notes,
        status, fetched_at)
      values (c_grades[i], v_prices[i], p_effective_on, 'ipt', c_url, p_raw_sha256,
        v_notes || 'jump_over_bound'::text, 'pending', p_now);
    end loop;
    v_audit := private.audit(null, 'fuel_price.hold', 'fuel_prices', 'ipt:' || p_effective_on::text,
      jsonb_build_object('effective_on', p_effective_on, 'ron95', p_ron95, 'ron98', p_ron98, 'diesel', p_diesel,
        'raw_sha256', v_hash));
    perform private.alert_fuel_price('jump', v_audit::text);
    return jsonb_build_object('outcome', 'held', 'new', true, 'cited', true);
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

revoke all on function svc.ingest_fuel_price(date, bigint, bigint, bigint, text, timestamptz)
  from public, anon, authenticated;
grant execute on function svc.ingest_fuel_price(date, bigint, bigint, bigint, text, timestamptz) to service_role;
comment on function svc.ingest_fuel_price(date, bigint, bigint, bigint, text, timestamptz) is
  'B69, 04 §7.7.1, S0-139: one IPT table; applies it when it passes the hard checks, holds it for an admin when it jumps past 20 %, else keeps the last price and alerts the admins. fuel-price-fetch only.';

-- The decision on a held table. The row's id decides every pending row of the same date and page, since a table is
-- applied whole.
create function private.decide_fuel_price(p_actor uuid, p_fuel_price_id bigint, p_reason text, p_approve boolean)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_row public.fuel_prices%rowtype;
  v_ids bigint[];
  v_grades public.fuel_grade[];
  v_values jsonb;
  v_check text;
begin
  if p_fuel_price_id is null then
    perform private.invalid_input('fuel_price_id', 'required');
  end if;
  -- The reader's and the entry's lock: a decision must not race them, or another admin.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public.fuel_prices'));
  select f.* into v_row from public.fuel_prices as f where f.id = p_fuel_price_id;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;
  if v_row.status <> 'pending' then
    raise exception using errcode = 'PT409', message = 'invalid_state', hint = 'errors.invalid_state',
      detail = pg_catalog.jsonb_build_object('state', v_row.status)::text;
  end if;
  select pg_catalog.array_agg(f.id order by f.id), pg_catalog.array_agg(f.grade order by f.id)
  into v_ids, v_grades
  from public.fuel_prices as f
  where f.status = 'pending' and f.effective_on = v_row.effective_on and f.raw_sha256 = v_row.raw_sha256;

  if p_approve then
    -- 06 §9.12: never over a price of the same date or a later one (an admin's entry, or a newer table).
    if exists (
      select 1 from public.fuel_prices as f
      where f.grade = any (v_grades) and f.status = 'approved' and f.effective_on >= v_row.effective_on) then
      raise exception using errcode = 'PT409', message = 'stale_price', hint = 'errors.stale_price';
    end if;
    -- The reader's value checks again, over what would be in force: a grade not held may have been entered since.
    select coalesce(pg_catalog.jsonb_object_agg(l.grade, l.price_lbp_per_20l), '{}') into v_values
    from (
      select distinct on (f.grade) f.grade, f.price_lbp_per_20l from public.fuel_prices as f
      where f.status = 'approved' or f.id = any (v_ids)
      order by f.grade, (f.id = any (v_ids)) desc, f.effective_on desc, f.decided_at desc, f.id desc
    ) as l;
    v_check := private.fuel_price_check(v_row.effective_on, (v_values ->> 'ron95')::bigint,
      (v_values ->> 'ron98')::bigint, (v_values ->> 'diesel')::bigint,
      v_row.effective_on); -- the date was judged when the table was read
    if v_check is not null then
      raise exception using errcode = 'PT400', message = 'fuel_price_invalid', hint = 'errors.fuel_price_invalid',
        detail = pg_catalog.jsonb_build_object('check', v_check)::text;
    end if;
    update public.fuel_prices as f set status = 'superseded'
    where f.grade = any (v_grades) and f.status = 'approved';
  end if;
  update public.fuel_prices as f
  set status = case when p_approve then 'approved' else 'rejected' end::public.price_status,
    decided_by = p_actor, decided_at = pg_catalog.now(), reason = p_reason
  where f.id = any (v_ids);
  return pg_catalog.jsonb_build_object('effective_on', v_row.effective_on, 'ids', pg_catalog.to_jsonb(v_ids),
    'status', case when p_approve then 'approved' else 'rejected' end);
end;
$$;
revoke all on function private.decide_fuel_price(uuid, bigint, text, boolean) from public, anon, authenticated, service_role;

create function public.admin_approve_fuel_price(p_fuel_price_id bigint, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_decided constant jsonb := private.decide_fuel_price(v_actor, p_fuel_price_id, v_reason, true);
begin
  perform private.audit(v_actor, 'fuel_price.approve', 'fuel_prices', p_fuel_price_id::text,
    pg_catalog.jsonb_build_object('effective_on', v_decided -> 'effective_on'), v_reason);
  return v_decided - 'effective_on';
end;
$$;
revoke all on function public.admin_approve_fuel_price(bigint, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_approve_fuel_price(bigint, text) to authenticated;
comment on function public.admin_approve_fuel_price(bigint, text) is
  'B69, 06 §9.12: an admin applies a held fuel table, with a reason.';

create function public.admin_reject_fuel_price(p_fuel_price_id bigint, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_decided constant jsonb := private.decide_fuel_price(v_actor, p_fuel_price_id, v_reason, false);
begin
  perform private.audit(v_actor, 'fuel_price.reject', 'fuel_prices', p_fuel_price_id::text,
    pg_catalog.jsonb_build_object('effective_on', v_decided -> 'effective_on'), v_reason);
  return v_decided - 'effective_on';
end;
$$;
revoke all on function public.admin_reject_fuel_price(bigint, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_reject_fuel_price(bigint, text) to authenticated;
comment on function public.admin_reject_fuel_price(bigint, text) is
  'B69, 06 §9.12: an admin refuses a held fuel table, with a reason; the last price stays.';

-- The rows as the console shows them, newest first; the decider by name.
create function private.fuel_price_rows(p_ids bigint[]) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', f.id, 'grade', f.grade, 'price_lbp_per_20l', f.price_lbp_per_20l, 'effective_on', f.effective_on,
      'decision_no', f.decision_no, 'source', f.source, 'source_url', f.source_url, 'notes', f.notes,
      'status', f.status, 'decided_by_name', p.first_name || ' ' || p.last_name, 'decided_at', f.decided_at, 'reason', f.reason,
      'fetched_at', f.fetched_at, 'change_pct', (
        select pg_catalog.round((f.price_lbp_per_20l - o.price_lbp_per_20l) * 100.0 / o.price_lbp_per_20l, 1)
        from public.fuel_prices as o
        where o.grade = f.grade and o.status in ('approved', 'superseded') and o.effective_on < f.effective_on
        order by o.effective_on desc, o.decided_at desc, o.id desc limit 1))
    order by f.effective_on desc, f.grade, f.id desc), '[]'::jsonb)
  from public.fuel_prices as f
  left join public.profiles as p on p.id = f.decided_by
  where f.id = any (p_ids)
$$;
revoke all on function private.fuel_price_rows(bigint[]) from public, anon, authenticated, service_role;

-- C12's fuel tab: the held rows, whatever their age; then the rows of the newest p_limit effective dates before
-- p_before; and the fetch's health.
create function public.admin_list_fuel_prices(p_before date default null, p_limit integer default 12) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_dates date[];
  v_more boolean;
  v_good timestamptz;
  v_failed_at timestamptz;
  v_failure text;
begin
  if p_limit is null or p_limit not between 1 and 52 then
    perform private.invalid_input('limit', 'range');
  end if;
  select pg_catalog.array_agg(d.effective_on order by d.effective_on desc) into v_dates
  from (
    select distinct f.effective_on from public.fuel_prices as f
    where p_before is null or f.effective_on < p_before
    order by f.effective_on desc limit p_limit + 1) as d;
  v_more := coalesce(pg_catalog.cardinality(v_dates), 0) > p_limit;
  v_dates := v_dates[1:p_limit];

  select pg_catalog.max(r.finished_at) into v_good from private.job_runs as r where r.job = 'fuel-price-read';
  select r.started_at, pg_catalog.substr(r.error, 8) into v_failed_at, v_failure from private.job_runs as r
  where r.job = 'fuel-price-fetch' and r.error like 'fetch: %'
  order by r.started_at desc limit 1;

  return pg_catalog.jsonb_build_object(
    'held', private.fuel_price_rows(array(
      select f.id from public.fuel_prices as f where f.status = 'pending')),
    'rows', private.fuel_price_rows(array(
      select f.id from public.fuel_prices as f where f.effective_on = any (v_dates) and f.status <> 'pending')),
    'next_before', case when v_more then v_dates[pg_catalog.cardinality(v_dates)] end,
    'health', pg_catalog.jsonb_build_object(
      'last_good_at', v_good,
      'last_failure_at', v_failed_at,
      'last_failure', v_failure,
      -- 04 §7.7.1 step 8: the price in force is over 7 days old, however often the page was read since.
      'stale', not exists (
        select 1 from public.fuel_prices as f
        where f.grade = 'ron95' and f.status = 'approved'
          and f.effective_on >= (pg_catalog.now() at time zone 'Asia/Beirut')::date - 7)));
end;
$$;
revoke all on function public.admin_list_fuel_prices(date, integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_list_fuel_prices(date, integer) to authenticated;
comment on function public.admin_list_fuel_prices(date, integer) is
  'B69, 06 §9.12: the fuel prices for C12, held ones included, with the fetch''s health. Admins only.';
