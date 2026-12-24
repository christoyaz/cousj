-- B32 (design 05 M13, 03 §4.5): the To answer and Sent boxes hold invites too. B31's function predates them, so a
-- pending invite was in neither box, while get_home already counted it on a line that opens the Requests tab.
-- Re-created with only the two box conditions; the grants stay.
create or replace function public.list_ride_requests(p_box text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
begin
  perform private.assert_active_member(v_uid);
  if p_box is null or p_box not in ('to_answer', 'sent', 'history') then
    perform private.invalid_input('box', 'one_of');
  end if;
  return coalesce((
    select jsonb_agg(x.v order by x.at desc, x.id)
    from (
      select r.id, coalesce(case when p_box = 'history' then r.decided_at end, r.created_at) as at,
        jsonb_build_object(
          'id', r.id, 'kind', r.kind, 'status', r.status,
          'role', case when r.driver_id = v_uid then 'driver' else 'passenger' end,
          'created_at', r.created_at, 'expires_at', r.expires_at, 'decided_at', r.decided_at,
          'closed_reason', r.closed_reason, 'note', r.note, 'pickup_label', r.pickup_label,
          'other_member', private.person(v_uid, case when r.driver_id = v_uid then r.passenger_id else r.driver_id end),
          'trip', private.request_trip(r.trip_id)) as v
      from public.ride_requests as r
      where case p_box
          -- A request waits for the trip's driver, an invite for its passenger.
          when 'to_answer' then (case r.kind when 'invite' then r.passenger_id else r.driver_id end) = v_uid
            and r.status = 'pending' and r.expires_at > v_now
          when 'sent' then (case r.kind when 'invite' then r.driver_id else r.passenger_id end) = v_uid
            and r.status = 'pending' and r.expires_at > v_now
          else (r.driver_id = v_uid or r.passenger_id = v_uid) and r.status <> 'pending'
            and r.decided_at > v_now - interval '168 hours'
        end
        and not private.is_blocked_between(v_uid,
          case when r.driver_id = v_uid then r.passenger_id else r.driver_id end)
      order by coalesce(case when p_box = 'history' then r.decided_at end, r.created_at) desc, r.id
      limit 50
    ) as x), '[]');
end;
$$;
comment on function public.list_ride_requests(text) is
  'B31, B32, 05 M13: the caller''s Requests boxes, seat requests and invites: to answer, sent and history (7 days).';
revoke all on function public.list_ride_requests(text) from public, anon, service_role;
grant execute on function public.list_ride_requests(text) to authenticated;
