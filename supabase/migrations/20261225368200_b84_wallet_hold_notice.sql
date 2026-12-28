-- B84, extra X6 (design 03 §3.20 `wallet.hold_created`): the passenger is told in the app, no push, when their share
-- of a seat is set aside. Only when money was held: nothing changes while paid rides are off.
--
-- replaces: private.bookings_wallet_hold 20261225360000
create or replace function private.bookings_wallet_hold() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_constraint text;
begin
  if private.wallet_hold(new.id) is not null then
    perform private.emit('wallet.hold_created', new.passenger_id,
      pg_catalog.jsonb_build_object('trip_id', new.trip_id), 'wallet.hold_created:' || new.id::text);
  end if;
  return null;
exception when check_violation then
  get stacked diagnostics v_constraint = constraint_name;
  if v_constraint is distinct from 'wallet_accounts_no_overdraft' then
    raise;
  end if;
  raise exception using errcode = 'PT402', message = 'insufficient_funds', hint = 'errors.insufficient_funds';
end;
$$;
revoke all on function private.bookings_wallet_hold() from public, anon, authenticated, service_role;
