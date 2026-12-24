-- B43 (design 02 "Account deletion"; 08 §20.4, §20.7): a route quote holds the points of other members than the one who asked: a
-- passenger's exact point in a driver's quote (the request's pickup, the pin, a booked stop), and the driver's origin, their home
-- point, in an invite quote the passenger asked. svc.delete_account removes only the member's own quotes. A BEFORE DELETE trigger
-- on public.profiles takes the others, so svc.delete_account's text is not touched (other pending parts rebuild it). The function
-- has removed the member's ride requests by then, so a quote naming a request that is gone goes (a bare profile delete still finds
-- the request by its passenger); their pins, seats and trips still name them.
-- private.route_cache is left alone: it never holds a member's pin (04 §3.3.5) and its key names nobody.

create function private.clear_member_route_quotes() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from private.route_quotes as q
  where (q.subject_request_id is not null
      and not exists (select 1 from public.ride_requests as r where r.id = q.subject_request_id))
    or q.subject_request_id in (select r.id from public.ride_requests as r where r.passenger_id = old.id)
    or q.subject_passenger_request_id in (select p.id from public.passenger_requests as p where p.passenger_id = old.id)
    -- A booked stop is in every later quote of the trip, whoever it is for.
    or q.trip_id in (select b.trip_id from public.bookings as b where b.passenger_id = old.id)
    -- Every quote of a trip starts at its driver's origin, whoever asked for it.
    or q.trip_id in (select t.id from public.trips as t where t.driver_id = old.id);
  return old;
end;
$$;
revoke all on function private.clear_member_route_quotes() from public, anon, authenticated, service_role;
comment on function private.clear_member_route_quotes() is
  'B43: trigger function; before a profile is deleted, deletes the route quotes that may hold the member''s exact points.';
create trigger profiles_clear_member_route_quotes before delete on public.profiles
  for each row execute function private.clear_member_route_quotes();
