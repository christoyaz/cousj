-- B32 (design 02 §6.4.1): a pending invite past expires_at no longer shows the inviting driver the pin's row, also
-- before job_trip_tick closes it; an accepted invite keeps its view. private.rls_pin_inviter is re-created word for
-- word from 20261221050000_b32_invite_links.sql but for the status line; same signature; grants written again.
-- replaces: private.rls_pin_inviter 20261221050000
create or replace function private.rls_pin_inviter(p_pin uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.ride_requests as r
    join public.passenger_requests as p on p.id = r.passenger_request_id
    where r.passenger_request_id = p_pin and r.kind = 'invite' and r.driver_id = (select auth.uid())
      and (r.status = 'accepted' or (r.status = 'pending' and r.expires_at > now()))
      -- The invite goes to the pin's owner, and that owner is outside the caller's block set (DM-7).
      and r.passenger_id = p.passenger_id
      and not (p.passenger_id = any ((select private.rls_block_set())::uuid[])))
    and private.is_active_member((select auth.uid()))
$$;
revoke all on function private.rls_pin_inviter(uuid) from public, anon, service_role;
grant execute on function private.rls_pin_inviter(uuid) to authenticated;
