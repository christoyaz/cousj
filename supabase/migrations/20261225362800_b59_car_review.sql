-- B59, C13 (x3-pricing-impact §4.3, 02 §6.11.2, 06 §9.13 with S0-139): a car saved as a category default waits for a
-- moderator, who approves it, lowers its category or rejects it. The price reads review_status. Forward-only.

create type public.vehicle_review_status as enum ('not_required', 'pending', 'approved', 'downgraded', 'rejected');
alter table public.vehicles
  add column review_status public.vehicle_review_status not null default 'not_required',
  add column review_reasons text[] not null default '{}',
  add column reviewed_by uuid references public.profiles (id) on delete set null,
  add column reviewed_at timestamptz;
create index vehicles_review_idx on public.vehicles (review_status) where review_status = 'pending';
create index vehicles_reviewed_by_idx on public.vehicles (reviewed_by);

create function private.vehicle_review_on_model() returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- upsert_vehicle writes the model on every save; the admin's own decision moves reviewed_at.
  if tg_op = 'UPDATE' then
    if new.vehicle_model_id is not distinct from old.vehicle_model_id or new.reviewed_at is distinct from old.reviewed_at then
      return new;
    end if;
  elsif new.reviewed_at is not null then
    return new;
  end if;
  if exists (select 1 from public.vehicle_models as m where m.id = new.vehicle_model_id and m.is_category_default) then
    new.review_status := 'pending';
    new.review_reasons := array['category_fallback'];
  else
    new.review_status := 'not_required';
    new.review_reasons := '{}';
  end if;
  new.reviewed_by := null;
  new.reviewed_at := null;
  return new;
end;
$$;
revoke all on function private.vehicle_review_on_model() from public, anon, authenticated, service_role;
comment on function private.vehicle_review_on_model() is
  'A category default model sets the car''s review to pending; another model clears it; the admin''s own decision is left alone (x3 §4.3).';
create trigger vehicles_review before insert or update of vehicle_model_id on public.vehicles
  for each row execute function private.vehicle_review_on_model();

-- The cars saved before this migration.
update public.vehicles as v set review_status = 'pending', review_reasons = array['category_fallback']
  from public.vehicle_models as m
  where m.id = v.vehicle_model_id and m.is_category_default and v.archived_at is null;

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "vehicle_review.decide": {"fields": ["decision", "category"], "reason": true}
    }'::jsonb)::text));
end;
$migration$;

create function public.admin_list_vehicle_reviews() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
begin
  perform private.assert_vehicles_on();
  return coalesce((
    select jsonb_agg(jsonb_build_object('vehicle_id', x.id, 'vehicle_model_id', x.vehicle_model_id,
        'owner', jsonb_build_object('user_id', x.owner_id, 'display_name', x.first_name || ' ' || x.last_name),
        'make', x.make, 'model', x.model, 'variant', x.variant, 'category', x.category, 'year', x.model_year,
        'l_per_100km', x.l_per_100km, 'kwh_per_100km', x.kwh_per_100km, 'reasons', to_jsonb(x.review_reasons),
        'created_at', x.created_at)
      order by x.created_at, x.id)
    from (
      select v.id, v.vehicle_model_id, v.owner_id, v.model_year, v.review_reasons, v.created_at,
        p.first_name, p.last_name, m.make, m.model, m.variant, m.category, m.l_per_100km, m.kwh_per_100km
      from public.vehicles as v
      join public.vehicle_models as m on m.id = v.vehicle_model_id
      join public.profiles as p on p.id = v.owner_id
      where v.review_status = 'pending' and v.archived_at is null and v.owner_id <> v_actor
      order by v.created_at, v.id limit 100) as x), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_vehicle_reviews() from public, anon, service_role;
grant execute on function public.admin_list_vehicle_reviews() to authenticated;
comment on function public.admin_list_vehicle_reviews() is
  'The cars waiting for review, oldest first, at most 100, the caller''s own left out; no plate (06 §9.13): moderator or admin with MFA.';

-- p_vehicle_model_id is the model the moderator was looking at: a car changed since is not decided unseen.
create function public.admin_decide_vehicle_review(p_vehicle_id uuid, p_vehicle_model_id bigint, p_decision text,
  p_reason text, p_category text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_reason constant text := private.require_reason(p_reason);
  v_now constant timestamptz := now();
  v_owner uuid;
  v_vehicle public.vehicles;
  v_old public.vehicle_models;
  v_model bigint;
  v_litres numeric;
  v_status public.vehicle_review_status;
begin
  perform private.assert_vehicles_on();
  if p_vehicle_id is null then
    perform private.invalid_input('vehicle_id', 'required');
  end if;
  if p_vehicle_model_id is null then
    perform private.invalid_input('vehicle_model_id', 'required');
  end if;
  if p_decision is null or p_decision not in ('approve', 'downgrade', 'reject') then
    perform private.invalid_input('decision', 'one_of');
  end if;
  if (p_decision = 'downgrade') <> (p_category is not null) then
    perform private.invalid_input('category', case when p_category is null then 'required' else 'not_allowed' end);
  end if;
  select v.owner_id into v_owner from public.vehicles as v where v.id = p_vehicle_id and v.archived_at is null;
  if v_owner is null then
    perform private.not_found('vehicle_id');
  end if;
  if v_owner = v_actor then
    raise exception using errcode = 'PT403', message = 'self_action_forbidden', hint = 'errors.self_action_forbidden';
  end if;
  -- The order a deletion takes them (03 §1.8): the member's private row, then the car.
  perform 1 from public.profile_private as pp where pp.user_id = v_owner for update;
  select v.* into v_vehicle from public.vehicles as v
    where v.id = p_vehicle_id and v.archived_at is null for no key update;
  if v_vehicle.id is null then
    perform private.not_found('vehicle_id');
  end if;
  if v_vehicle.review_status <> 'pending' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_vehicle.review_status, 'allowed', array['pending'])::text,
      hint = 'errors.invalid_state';
  end if;
  if v_vehicle.vehicle_model_id <> p_vehicle_model_id then
    raise exception using errcode = 'PT409', message = 'version_conflict', hint = 'errors.version_conflict';
  end if;
  v_model := v_vehicle.vehicle_model_id;
  v_status := case p_decision when 'approve' then 'approved' when 'reject' then 'rejected' else 'downgraded' end;
  if p_decision = 'downgrade' then
    select m.* into v_old from public.vehicle_models as m where m.id = v_vehicle.vehicle_model_id;
    select m.id, m.l_per_100km into v_model, v_litres from public.vehicle_models as m
      where m.is_category_default and m.active and m.category::text = p_category;
    -- Lower only: a decision here never raises what a passenger can be asked.
    if v_litres is null or v_old.l_per_100km is null or v_litres >= v_old.l_per_100km then
      perform private.invalid_input('category', 'lower_only');
    end if;
  end if;
  update public.vehicles as v
    set vehicle_model_id = v_model, review_status = v_status, reviewed_by = v_actor, reviewed_at = v_now
    where v.id = p_vehicle_id;
  -- The message before the audit row, which locks the hash chain last (03 §1.8).
  perform private.sanction_notify('vehicle.review_decided', v_owner, jsonb_build_object('vehicle_id', p_vehicle_id),
    'vehicle.review_decided:' || p_vehicle_id::text || ':' || extract(epoch from v_now)::text);
  perform private.audit(v_actor, 'vehicle_review.decide', 'vehicle', p_vehicle_id::text,
    jsonb_strip_nulls(jsonb_build_object('decision', p_decision, 'category', p_category)), v_reason);
  return jsonb_build_object('vehicle_id', p_vehicle_id, 'review_status', v_status);
end;
$$;
revoke all on function public.admin_decide_vehicle_review(uuid, bigint, text, text, text) from public, anon, service_role;
grant execute on function public.admin_decide_vehicle_review(uuid, bigint, text, text, text) to authenticated;
comment on function public.admin_decide_vehicle_review(uuid, bigint, text, text, text) is
  'Decides a pending car review (06 §9.13): approve, downgrade to a smaller category default, or reject; a reason; moderator or admin with MFA, never their own car; the driver told; audited vehicle_review.decide.';
