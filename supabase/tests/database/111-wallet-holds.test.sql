-- B82 part 2, extra X6 (design 02 §6.12.4; 03 §3.19, DL-15; design review log X6-7): money set aside for a seat,
-- settled once, returned by the kill switch, and closed when a member goes. Pretend money, demo members only (08
-- W-3). Nothing places a hold on its own yet. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(29);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.b(p_n integer) returns uuid
language sql immutable as $$ select ('a3300000-0000-4000-8000-00000000000' || p_n)::uuid $$;
create function pg_temp.money(p_code text) returns text
language sql volatile as $$
  select coalesce(sum(a.balance_minor) filter (where a.kind = 'user_available'), 0) || '/'
    || coalesce(sum(a.balance_minor) filter (where a.kind = 'user_held'), 0)
  from wallet.wallet_accounts as a where a.owner_id = pg_temp.uid(p_code)
$$;
create function pg_temp.breaks() returns text
language sql volatile as $$
  select coalesce(string_agg(distinct b.rule, ',' order by b.rule), '') from private.wallet_invariant_breaks() as b
$$;
create function pg_temp.hold(p_n integer) returns wallet.wallet_holds
language sql stable as $$ select h from wallet.wallet_holds as h where h.booking_id = pg_temp.b(p_n) $$;
create function pg_temp.switch(p_on boolean) returns void
language sql volatile as $$
  update public.app_settings set value = to_jsonb(p_on) where key = 'wallet.enabled'
$$;

-- Three confirmed seats at $1.65.
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
  window_end_at, edit_seq_seen)
select pg_temp.b(v.n), t.id, pg_temp.uid(v.code), t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at,
  t.window_end_at, t.edit_seq
from public.trips as t, (values (4, 'U-CXL'), (5, 'U-BLK')) as v (n, code)
where t.id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set price_locked_minor = 165 where id in (pg_temp.b(1), pg_temp.b(4), pg_temp.b(5));

select is((select c.relrowsecurity from pg_catalog.pg_class as c where c.oid = 'wallet.wallet_holds'::regclass), true,
  'holds enable row level security');
select is((select count(*)::integer from unnest(array['anon', 'authenticated', 'service_role']) as r (name),
    unnest(array['select', 'insert', 'update', 'delete']) as p (name)
  where has_table_privilege(r.name, 'wallet.wallet_holds', p.name)), 0, 'and no client role holds a privilege');

-- Switched off, or a member who is not a demo member: nothing happens at all.
update public.profiles set is_demo = true where id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'),
  pg_temp.uid('U-CXL'), pg_temp.uid('U-BLK'));
select is(private.wallet_hold(pg_temp.b(1)), null, 'switched off, no money is set aside');
select is((select count(*)::integer from wallet.wallet_accounts where owner_id is not null), 0,
  'and no member gets an account');
select pg_temp.switch(true);
update public.profiles set is_demo = false where id = pg_temp.uid('U-DRV');
select is(private.wallet_hold(pg_temp.b(1)), null, 'a ride with a driver who is not a demo member stays free');
update public.profiles set is_demo = true where id = pg_temp.uid('U-DRV');

-- The hold (03 §3.19 WH-1).
update public.bookings set price_locked_minor = 0 where id = pg_temp.b(1);
select is(private.wallet_hold(pg_temp.b(1)), null, 'a free seat holds nothing');
update public.bookings set price_locked_minor = 2001 where id = pg_temp.b(1);
select throws_ok($$select private.wallet_hold(pg_temp.b(1))$$, '23514', null, 'a seat above the balance is refused');
update public.bookings set price_locked_minor = 165 where id = pg_temp.b(1);
select isnt(private.wallet_hold(pg_temp.b(1)), null, 'the seat price is set aside');
select is(pg_temp.money('U-ACC'), '1835/165', 'out of the $20 each demo member starts with');
select is(private.wallet_hold(pg_temp.b(1)), (pg_temp.hold(1)).id, 'again, it is the same hold');
select is(pg_temp.money('U-ACC'), '1835/165', 'and nothing more moves');

-- The settlement: once, and never more than was held.
select throws_ok($$select private.wallet_settle((pg_temp.hold(1)).id, 166, 'arrival')$$, 'PT400', 'invalid_input',
  'a driver is never paid more than the hold');
select lives_ok($$select private.wallet_settle((pg_temp.hold(1)).id, 100, 'arrival')$$, 'the ride is paid');
select is(pg_temp.money('U-ACC') || ' ' || pg_temp.money('U-DRV'), '1900/0 2100/0',
  'the driver gets the price, the passenger the rest');
select is((select row(h.status, h.outcome, h.rule, h.released_minor, h.returned_minor)::text
  from pg_temp.hold(1) as h), '(settled,split,arrival,100,65)', 'the hold records it');
select private.wallet_settle((pg_temp.hold(1)).id, 165, 'arrival');
select is(pg_temp.money('U-DRV'), '2100/0', 'a settled hold is never paid again');
select is(pg_temp.breaks(), '', 'the books agree');

-- A member who goes (X6-7): their open hold comes back, what is left is written off, the accounts close.
select private.wallet_hold(pg_temp.b(4));
select private.wallet_close_member(pg_temp.uid('U-CXL'));
select is((select row(h.status, h.outcome)::text from pg_temp.hold(4) as h), '(settled,returned)',
  'the open hold goes back');
select is((select count(*)::integer from wallet.wallet_accounts as a
  where a.owner_id = pg_temp.uid('U-CXL') and (a.closed_at is null or a.balance_minor <> 0)), 0,
  'every account of theirs is empty and closed');
select is((select sum(l.amount_minor)::bigint from wallet.wallet_ledger as l
  join wallet.wallet_accounts as a on a.id = l.account_id where a.kind = 'platform_writeoff' and l.journal_id in
    (select j.id from wallet.wallet_journals as j where j.reason = 'account_deleted')), 2000::bigint,
  'the whole balance is written off, with its reason');
select is(private.wallet_hold(pg_temp.b(4)), (pg_temp.hold(4)).id, 'and nothing is held for them again');

-- The kill switch (03 §3.19, DL-15): turning it off returns every open hold, and tells the payer.
select private.wallet_hold(pg_temp.b(5));
select is(pg_temp.money('U-BLK'), '1835/165', 'a seat is held');
select pg_temp.switch(false);
select is(pg_temp.money('U-BLK'), '2000/0', 'the switch gives it back');
select is((select row(h.status, h.outcome, h.rule)::text from pg_temp.hold(5) as h), '(settled,returned,admin)',
  'as an admin''s return');
select is((select count(*)::integer from public.notifications as n
  where n.user_id = pg_temp.uid('U-BLK') and n.type = 'wallet.disabled'), 1, 'and the payer is told once');
select is((select status::text from public.bookings where id = pg_temp.b(5)), 'confirmed', 'the seat stays booked');
select is(pg_temp.breaks(), '', 'the books still agree');

-- Deleting a profile runs the same closing.
select is((select t.tgname::text from pg_catalog.pg_trigger as t where t.tgrelid = 'public.profiles'::regclass
  and t.tgname = 'profiles_close_wallet'), 'profiles_close_wallet', 'deletion closes the wallet first');
create temporary table gone as select pg_temp.uid('U-ACC') as id;
grant select on gone to public;
select tests.authenticate_as('U-ACC');
select public.request_account_deletion();
reset role;
select lives_ok($$select svc.delete_account((select id from gone), now() + interval '11 days')$$,
  'a member with money in the test wallet can still be deleted');

select * from finish();
rollback;
