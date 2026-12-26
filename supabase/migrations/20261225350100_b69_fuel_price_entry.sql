-- B69, extra X3: an admin types a fuel price when the page gives none or is wrong (design 04 §7.7.1, 06 §9.12,
-- x3-pricing-impact §2.1). The value checks move into one function that the reader and the entry both call.
--
-- replaces: svc.ingest_fuel_price 20261225348900

-- Several admin revisions of one date are allowed; fuel_prices_approved_key still allows one approved row.
alter table public.fuel_prices drop constraint fuel_prices_source_key;
create unique index fuel_prices_source_key on public.fuel_prices (grade, effective_on, source) where source <> 'admin';

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "fuel_price.enter": {"fields": ["grade", "price_lbp_per_20l", "effective_on"], "reason": true}
    }'::jsonb)::text));
end;
$migration$;

-- 04 §7.7.1 step 5, the checks on the values alone, in LBP per 20 L; a null grade is not compared. Returns the first
-- failed check, or null.
create function private.fuel_price_check(p_effective_on date, p_ron95 bigint, p_ron98 bigint, p_diesel bigint, p_today date)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when least(p_ron95, p_ron98, p_diesel) < 500000 or greatest(p_ron95, p_ron98, p_diesel) > 10000000
      then 'price_range'
    when p_effective_on > p_today then 'future_date'
    when p_ron98 < p_ron95 then 'ron98_below_ron95'
    when abs(p_diesel - p_ron95) * 2 > p_ron95 then 'diesel_ratio'
  end
$$;
revoke all on function private.fuel_price_check(date, bigint, bigint, bigint, date)
  from public, anon, authenticated, service_role;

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
  'B69 part 3, 04 §7.7.1, S0-139: one IPT table; applies it when it passes the hard checks, else keeps the last price and alerts the admins. fuel-price-fetch only.';

-- 06 §9.12 (AC-10): the entry is approved at once. A person correcting a past date is the point, so neither the
-- reader's two date rules nor a jump bound applies. The other grades are compared with their latest approved rows.
create function public.admin_enter_fuel_price(
  p_grade public.fuel_grade, p_price_lbp_per_20l bigint, p_effective_on date, p_source_url text, p_decision_no text,
  p_reason text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_decision_no constant text := nullif(pg_catalog.btrim(p_decision_no), '');
  v_latest jsonb;
  v_check text;
  v_id bigint;
begin
  if p_grade is null then
    perform private.invalid_input('grade', 'required');
  end if;
  if p_price_lbp_per_20l is null then
    perform private.invalid_input('price_lbp_per_20l', 'required');
  end if;
  if p_effective_on is null then
    perform private.invalid_input('effective_on', 'required');
  end if;
  -- A price row is never edited, so a slip is refused here: a date long past (-infinity too),
  if p_effective_on < date '2020-01-01' then
    perform private.invalid_input('effective_on', 'range');
  end if;
  -- and what members would read: an address is printable ASCII with a bare host, no user name.
  if p_source_url is null or p_source_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?([/?#][!-~]*)?$'
    or pg_catalog.char_length(p_source_url) > 500 then
    perform private.invalid_input('source_url', 'format');
  end if;
  if v_decision_no is not null
    and not (private.is_clean_text(v_decision_no, 40) and private.no_personal_data(v_decision_no)) then
    perform private.invalid_input('decision_no', 'format');
  end if;
  -- The reader's lock: the comparisons below must not race a fetched table.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public.fuel_prices'));

  select coalesce(pg_catalog.jsonb_object_agg(l.grade, l.price_lbp_per_20l), '{}') into v_latest
  from (
    select distinct on (f.grade) f.grade, f.price_lbp_per_20l from public.fuel_prices as f
    where f.status = 'approved' order by f.grade, f.effective_on desc, f.decided_at desc, f.id desc
  ) as l;
  v_latest := v_latest || pg_catalog.jsonb_build_object(p_grade, p_price_lbp_per_20l);
  v_check := private.fuel_price_check(p_effective_on, (v_latest ->> 'ron95')::bigint, (v_latest ->> 'ron98')::bigint,
    (v_latest ->> 'diesel')::bigint, (pg_catalog.now() at time zone 'Asia/Beirut')::date);
  -- The other grades' stored values are inside the range, so a range refusal is about this entry.
  if v_check is not null then
    raise exception using errcode = 'PT400', message = 'fuel_price_invalid', hint = 'errors.fuel_price_invalid',
      detail = pg_catalog.jsonb_build_object('check', v_check)::text;
  end if;

  update public.fuel_prices as f set status = 'superseded'
  where f.grade = p_grade and f.effective_on = p_effective_on and f.status = 'approved';
  -- No page was read: the hash is that of the entry's own text.
  insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, decision_no, source, source_url, raw_sha256,
    status, decided_by, decided_at, reason)
  values (p_grade, p_price_lbp_per_20l, p_effective_on, v_decision_no, 'admin', p_source_url,
    pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
      pg_catalog.concat_ws('|', p_grade, p_price_lbp_per_20l, p_effective_on, p_source_url), 'UTF8')), 'hex'),
    'approved', v_actor, pg_catalog.now(), v_reason)
  returning id into v_id;
  perform private.audit(v_actor, 'fuel_price.enter', 'fuel_prices', v_id::text,
    pg_catalog.jsonb_build_object('grade', p_grade, 'price_lbp_per_20l', p_price_lbp_per_20l,
      'effective_on', p_effective_on), v_reason);
  return pg_catalog.jsonb_build_object('id', v_id);
end;
$$;
revoke all on function public.admin_enter_fuel_price(public.fuel_grade, bigint, date, text, text, text)
  from public, anon, service_role;
grant execute on function public.admin_enter_fuel_price(public.fuel_grade, bigint, date, text, text, text)
  to authenticated;
comment on function public.admin_enter_fuel_price(public.fuel_grade, bigint, date, text, text, text) is
  'B69, 06 §9.12: an admin enters one grade''s fuel price; admin with MFA, a reason, audited fuel_price.enter.';
