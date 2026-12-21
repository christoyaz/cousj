-- B32 part 3a, B1a (design 02 §6.4.1, §6.4.2, §6.4.3; 03 §3.3 PR-3, §3.4 RQ-1, RQ-5; 08 V-3 as amended by S0-96, V-5,
-- V-6, §20.4; BUILD-STEPS B32): the links an invite needs, before `create_invite` (part B1b) sends one. A pending
-- invite comes from a pin (`passenger_request_id`) and holds the quote it was priced on (`invite_quote_id`); an invite
-- quote names its pin. The inviting driver reads the pin row (02 §6.4.1's second branch) without its point and label,
-- which leave the column grant for every reader (S0-96: the exact point reaches the driver whose invite the passenger
-- accepts). Removing a pin cancels its pending invites (PR-3); an invite's expiry tells the driver (RQ-5).

-- 02 §6.4.3: the pin an invite comes from, and its quote (no FK: quotes are purged daily). The CHECK holds while
-- the invite is pending: the pin's own deletion, 7 days after its time (08 §20.4), sets the link null on a closed
-- invite, which 02's plain "kind = 'request' or passenger_request_id is not null" would refuse.
alter table public.ride_requests
  add column passenger_request_id uuid references public.passenger_requests (id) on delete set null,
  add column invite_quote_id uuid,
  add constraint ride_requests_invite_pin_chk
    check (kind = 'request' or passenger_request_id is not null or status <> 'pending');
create index ride_requests_passenger_request_idx on public.ride_requests (passenger_request_id)
  where passenger_request_id is not null;
-- #216's column grant, with the pin's id (its owner and its inviting driver know it); the quote's id stays out.
grant select (passenger_request_id) on public.ride_requests to authenticated;

-- 02 §6.4.2: the pin an invite quote prices.
alter table private.route_quotes add column subject_passenger_request_id uuid;

-- 02 §6.4.1's second branch: the caller sent a pending or accepted invite from the pin, its passenger outside the
-- caller's block set either way (DM-7), the caller an active member (DM-8). A declined, withdrawn, expired or
-- cancelled invite ends the view.
create function private.rls_pin_inviter(p_pin uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.ride_requests as r
    join public.passenger_requests as p on p.id = r.passenger_request_id
    where r.passenger_request_id = p_pin and r.kind = 'invite' and r.driver_id = (select auth.uid())
      and r.status in ('pending', 'accepted')
      -- The invite goes to the pin's owner, and that owner is outside the caller's block set (DM-7).
      and r.passenger_id = p.passenger_id
      and not (p.passenger_id = any ((select private.rls_block_set())::uuid[])))
    and private.is_active_member((select auth.uid()))
$$;
revoke all on function private.rls_pin_inviter(uuid) from public, anon, service_role;
grant execute on function private.rls_pin_inviter(uuid) to authenticated;

drop policy passenger_requests_select on public.passenger_requests;
create policy passenger_requests_select on public.passenger_requests for select to authenticated using (
  passenger_id = (select auth.uid()) or private.rls_pin_inviter(id));
-- S0-96, 08 V-3, V-4: the point and the typed label leave the grant, for every reader (fail closed).
revoke select on public.passenger_requests from authenticated;
grant select (id, passenger_id, campus_id, direction, time_kind, local_date, local_time, needed_at, note, status,
  matched_booking_id, expires_at, created_at, updated_at) on public.passenger_requests to authenticated;

-- 03 PR-3: part 1's cancel_passenger_request, now also cancelling the pin's pending invites (closed_reason
-- pin_cancelled; 03 §3.20 names no event for it).
create or replace function public.cancel_passenger_request(p_passenger_request_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.passenger_requests;
begin
  perform private.assert_active_member(v_uid);
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_uid));
  select * into v from public.passenger_requests as p
  where p.id = p_passenger_request_id and p.passenger_id = v_uid
  for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'passenger_request_id')::text, hint = 'errors.not_found';
  end if;
  if v.status <> 'open' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('status', v.status)::text, hint = 'errors.invalid_state';
  end if;
  update public.passenger_requests as p set status = 'cancelled' where p.id = v.id;
  update public.ride_requests as r set status = 'cancelled', closed_reason = 'pin_cancelled', decided_at = now()
  where r.passenger_request_id = v.id and r.kind = 'invite' and r.status = 'pending';
  return jsonb_build_object('passenger_request_id', v.id, 'status', 'cancelled');
end;
$$;
revoke all on function public.cancel_passenger_request(uuid) from public, anon, service_role;
grant execute on function public.cancel_passenger_request(uuid) to authenticated;
comment on function public.cancel_passenger_request(uuid) is
  'B32, 03 PR-3: the owner removes an open request pin; its pending invites are cancelled with it.';

-- 03 RQ-5, PR-4: part 1's job, with each invite's expiry told to its driver (invite.expired, 03 §3.20); a request's
-- still goes to its passenger.
create or replace function private.job_expire_requests(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v public.ride_requests;
  v_trip public.trips;
  v_rows integer := 0;
begin
  -- 03 §1.8: queue-like work rows, FOR UPDATE SKIP LOCKED, each re-checked after the lock.
  for v_id in
    select r.id from public.ride_requests as r
    where r.status = 'pending' and r.expires_at <= p_now
    order by r.expires_at, r.id
    for update skip locked
  loop
    update public.ride_requests as r set status = 'expired', closed_reason = 'expiry', decided_at = p_now
    where r.id = v_id and r.status = 'pending' and r.expires_at <= p_now
    returning * into v;
    if found then
      v_rows := v_rows + 1;
      select * into v_trip from public.trips as t where t.id = v.trip_id;
      if v.kind = 'invite' and v.driver_id is not null then
        perform private.emit('invite.expired', v.driver_id,
          jsonb_build_object('request_id', v.id, 'trip_id', v.trip_id, 'campus_id', v_trip.campus_id,
            'direction', v_trip.direction),
          'invite.expired:' || v.id::text, p_now);
      elsif v.kind = 'request' and v.passenger_id is not null then
        perform private.emit('request.expired', v.passenger_id,
          jsonb_build_object('request_id', v.id, 'trip_id', v.trip_id, 'campus_id', v_trip.campus_id,
            'direction', v_trip.direction),
          'request.expired:' || v.id::text, p_now);
      end if;
    end if;
  end loop;
  -- PR-4: the pins, the same way.
  for v_id in
    select p.id from public.passenger_requests as p
    where p.status = 'open' and p.expires_at <= p_now
    order by p.expires_at, p.id
    for update skip locked
  loop
    update public.passenger_requests as p set status = 'expired'
    where p.id = v_id and p.status = 'open' and p.expires_at <= p_now;
    if found then
      v_rows := v_rows + 1;
    end if;
  end loop;
  return v_rows;
end;
$$;
revoke all on function private.job_expire_requests(timestamptz) from public, anon, authenticated, service_role;

-- 03 RQ-5: the one body that expires a pending row outside the job (a trip's lapse, a re-quote, an accept or decline
-- past its expiry): a request tells its passenger (request.expired), an invite tells its driver (invite.expired,
-- 03 §3.20), each with the dedupe key the expiry job uses, so the two never tell twice. The caller holds the row's lock.
create or replace function private.expire_request(p_request_id uuid, p_now timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v public.ride_requests;
  v_trip public.trips;
begin
  update public.ride_requests as r set status = 'expired', closed_reason = 'expiry', decided_at = p_now
  where r.id = p_request_id and r.status = 'pending'
  returning * into v;
  if found then
    select * into v_trip from public.trips as t where t.id = v.trip_id;
    if v.kind = 'invite' and v.driver_id is not null then
      perform private.emit('invite.expired', v.driver_id,
        jsonb_build_object('request_id', v.id, 'trip_id', v.trip_id, 'campus_id', v_trip.campus_id,
          'direction', v_trip.direction),
        'invite.expired:' || v.id::text, p_now);
    elsif v.kind = 'request' and v.passenger_id is not null then
      perform private.emit('request.expired', v.passenger_id,
        jsonb_build_object('request_id', v.id, 'trip_id', v.trip_id, 'campus_id', v_trip.campus_id,
          'direction', v_trip.direction),
        'request.expired:' || v.id::text, p_now);
    end if;
  end if;
end;
$$;
revoke all on function private.expire_request(uuid, timestamptz) from public, anon, authenticated, service_role;
