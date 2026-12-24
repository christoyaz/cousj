-- B57: a deleted member's cars go before the profile does. svc.delete_account clears the home point of the past
-- rides and then deletes the profile in the same transaction, so PostgreSQL checks those rides' vehicle_id again
-- while the cascade removes the car, before the set null runs: 23503, and the member could never be deleted. A
-- trigger, so that svc.delete_account's text stays as it is.
create function private.profiles_drop_cars() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.vehicles as v where v.owner_id = old.id;
  return old;
end;
$$;
revoke all on function private.profiles_drop_cars() from public, anon, authenticated, service_role;
create trigger profiles_drop_cars before delete on public.profiles
  for each row execute function private.profiles_drop_cars();
