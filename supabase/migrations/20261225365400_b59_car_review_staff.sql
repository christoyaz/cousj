-- B59 (06 R-11): a moderator does not decide another staff member's car, nor see it waiting; an admin does.
-- Forward-only.
-- replaces: public.admin_list_vehicle_reviews 20261225364300
-- replaces: public.admin_decide_vehicle_review 20261225364300

create or replace function public.admin_list_vehicle_reviews() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_admin constant boolean := private.has_role(v_actor, 'admin');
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
        and (v_admin or not exists (select 1 from public.user_roles as ur where ur.user_id = v.owner_id))
      order by v.created_at, v.id limit 100) as x), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_vehicle_reviews() from public, anon, service_role;
grant execute on function public.admin_list_vehicle_reviews() to authenticated;
comment on function public.admin_list_vehicle_reviews() is
  'The cars waiting for review, oldest first, at most 100, the caller''s own left out, and for a moderator other staff''s; no plate (06 §9.13): moderator or admin with MFA.';

create or replace function public.admin_decide_vehicle_review(p_vehicle_id uuid, p_vehicle_model_id bigint, p_model_year integer,
  p_decision text, p_reason text, p_category text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_reason constant text := private.require_reason(p_reason);
  v_admin constant boolean := private.has_role(v_actor, 'admin');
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
  if p_model_year is null then
    perform private.invalid_input('model_year', 'required');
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
  -- The lock the owner's saves and deletes of cars and their account deletion take (03 §1.8 level 4), then the car:
  -- a save already running cannot write the old model back over the decision. No row of the member before it, which
  -- a deletion locks after it.
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_owner));
  select v.* into v_vehicle from public.vehicles as v
    where v.id = p_vehicle_id and v.archived_at is null for no key update;
  if v_vehicle.id is null then
    perform private.not_found('vehicle_id');
  end if;
  -- Read under the lock, so a role granted while this waited counts.
  if not v_admin and exists (select 1 from public.user_roles as ur where ur.user_id = v_owner) then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;
  if v_vehicle.review_status <> 'pending' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_vehicle.review_status, 'allowed', array['pending'])::text,
      hint = 'errors.invalid_state';
  end if;
  if v_vehicle.vehicle_model_id <> p_vehicle_model_id or v_vehicle.model_year <> p_model_year then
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
revoke all on function public.admin_decide_vehicle_review(uuid, bigint, integer, text, text, text) from public, anon, service_role;
grant execute on function public.admin_decide_vehicle_review(uuid, bigint, integer, text, text, text) to authenticated;
comment on function public.admin_decide_vehicle_review(uuid, bigint, integer, text, text, text) is
  'Decides a pending car review (06 §9.13): approve, downgrade to a smaller category default, or reject; a reason; moderator or admin with MFA, never their own car, another staff member''s by an admin; the driver told; audited vehicle_review.decide.';
