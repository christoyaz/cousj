-- B32 part 3b, the app's "Invite withdrawn" inbox title: the notice a passenger gets when a driver takes back an invite names
-- its kind. Only this function changes; its checks, locks, idempotency and replies are as before.

-- 03 RQ-4, §3.20: withdraw_ride_request as 20261221140000_b32_invite_decline_withdraw.sql wrote it, with one change: the
-- request.withdrawn the passenger gets for a driver's withdrawn invite carries ctx kind = 'invite', so the inbox can
-- title it "Invite withdrawn" (a seat request's notice to its driver is unchanged, with no kind).
create or replace function public.withdraw_ride_request(p_request_id uuid, p_client_request_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_response jsonb;
  v public.ride_requests;
  v_trip public.trips;
  v_other uuid;
begin
  perform private.assert_active_member(v_uid);
  v_response := private.idem_begin(v_uid, 'withdraw_ride_request', p_client_request_id,
    jsonb_build_object('request_id', p_request_id));
  if v_response is not null then
    return v_response;
  end if;
  -- The creator of a request is its passenger, of an invite its driver; anyone else not_found.
  select * into v from public.ride_requests as r where r.id = p_request_id;
  if not found or v.kind = 'request' and v.passenger_id is distinct from v_uid
    or v.kind = 'invite' and v.driver_id is distinct from v_uid then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'request_id')::text, hint = 'errors.not_found';
  end if;
  -- 03 §1.8: the trip, then the caller, then the request.
  select * into v_trip from public.trips as t where t.id = v.trip_id for update;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_uid));
  select * into v from public.ride_requests as r where r.id = p_request_id for update;
  -- RQ-5 (issue #202): a pending request past its expiry that the tick has not closed yet is expired, not
  -- withdrawn: the driver gets no request.withdrawn, and the outcome is returned and stored for the key (03 §1.4),
  -- as an accept after the expiry returns it (03 §4.5, RC-7). The creator is the caller, so it learns the outcome
  -- from the answer: private.emit never tells a caller about its own call (03 §3.20).
  if v.status = 'pending' and v.expires_at <= now() then
    perform private.expire_request(v.id, now());
    return private.idem_finish(v_uid, p_client_request_id,
      jsonb_build_object('request_id', v.id, 'status', 'expired'));
  end if;
  if v.status <> 'pending' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'allowed', array['pending'])::text, hint = 'errors.invalid_state';
  end if;
  update public.ride_requests as r set status = 'withdrawn', decided_at = now() where r.id = v.id;
  -- The counterpart is told in-app: the driver of a request, the passenger of an invite (03 §3.20).
  v_other := case v.kind when 'invite' then v.passenger_id else v.driver_id end;
  if v_other is not null then
    perform private.emit('request.withdrawn', v_other,
      jsonb_build_object('request_id', v.id, 'trip_id', v.trip_id, 'campus_id', v_trip.campus_id,
        'direction', v_trip.direction) || case v.kind when 'invite' then jsonb_build_object('kind', 'invite')
        else '{}'::jsonb end, 'request.withdrawn:' || v.id::text);
  end if;
  return private.idem_finish(v_uid, p_client_request_id,
    jsonb_build_object('request_id', v.id, 'status', 'withdrawn'));
end;
$$;
revoke all on function public.withdraw_ride_request(uuid, uuid) from public, anon, service_role;
grant execute on function public.withdraw_ride_request(uuid, uuid) to authenticated;
comment on function public.withdraw_ride_request(uuid, uuid) is
  'B31, B32, 03 RQ-4: the passenger takes back its pending seat request, the driver its pending invite; the other member is told in-app.';
