-- B82 part 2, extra X6 (design review log X6-7; 03 §3.19): a member who deletes their account. A ride already taken is
-- paid first, a seat still ahead goes back, and only then is what is left written off. Pretend money, demo members
-- only. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(8);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.b(p_n integer) returns uuid
language sql immutable as $$ select ('a3300000-0000-4000-8000-00000000000' || p_n)::uuid $$;
create function pg_temp.money(p_user uuid) returns text
language sql volatile as $$
  select coalesce(sum(a.balance_minor) filter (where a.kind = 'user_available'), 0) || '/'
    || coalesce(sum(a.balance_minor) filter (where a.kind = 'user_held'), 0)
  from wallet.wallet_accounts as a where a.owner_id = p_user
$$;
create temporary table who as select pg_temp.uid('U-ACC') as acc, pg_temp.uid('U-CXL') as cxl, pg_temp.uid('U-DRV') as drv;
grant select on who to public;

-- Two held seats at $1.65 on one trip: U-ACC's ride is under way and the trip arrives, U-CXL's is priced lower at
-- settlement.
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
  window_end_at, edit_seq_seen)
select pg_temp.b(4), t.id, pg_temp.uid('U-CXL'), t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at,
  t.window_end_at, t.edit_seq
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set price_locked_minor = 165 where id in (pg_temp.b(1), pg_temp.b(4));
update public.profiles set is_demo = true where id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'), pg_temp.uid('U-CXL'));
update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';
select private.wallet_hold(pg_temp.b(1));
select private.wallet_hold(pg_temp.b(4));
select is(pg_temp.money(pg_temp.uid('U-ACC')) || ' ' || pg_temp.money(pg_temp.uid('U-CXL')), '1835/165 1835/165',
  'two seats are held');

set local session_replication_role = replica;
update public.trips set status = 'arrived', started_at = now(), arrived_at = now()
where id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set status = 'boarded' where id = pg_temp.b(1);
update public.bookings set status = 'completed', price_final_minor = 120 where id = pg_temp.b(4);
set local session_replication_role = origin;

-- The passenger of the ride under way goes: the seat completes and the driver is paid before anything is written off.
select tests.authenticate_as('U-ACC');
select public.request_account_deletion();
reset role;
select lives_ok($$select svc.delete_account((select acc from who), now() + interval '11 days')$$,
  'a passenger with a held seat can be deleted');
select is((select row(h.status, h.rule, h.released_minor, h.returned_minor)::text from wallet.wallet_holds as h
  where h.booking_id = pg_temp.b(1)), '(settled,arrival,165,0)', 'the ride they took is paid');
select is(pg_temp.money(pg_temp.uid('U-DRV')), '2165/0', 'to the driver');
select is((select sum(l.amount_minor)::bigint from wallet.wallet_ledger as l
  join wallet.wallet_accounts as a on a.id = l.account_id where a.kind = 'platform_writeoff' and l.journal_id in
    (select j.id from wallet.wallet_journals as j where j.reason = 'account_deleted')), 1835::bigint,
  'only what was theirs is written off');

-- The driver goes: the other ride, completed, is charged at its final price and the passenger gets the rest.
set local session_replication_role = replica;
update public.reports set status = 'actioned', closed_at = now() where id = 'a3900000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select tests.authenticate_as('U-DRV');
select public.request_account_deletion();
reset role;
select lives_ok($$select svc.delete_account((select drv from who), now() + interval '11 days')$$,
  'a driver a held seat is owed to can be deleted');
select is(pg_temp.money((select cxl from who)), '1880/0', 'the passenger pays the final price and no more');
set constraints all immediate;
select is((select count(*)::integer from private.wallet_invariant_breaks()), 0, 'the books agree');

select * from finish();
rollback;
