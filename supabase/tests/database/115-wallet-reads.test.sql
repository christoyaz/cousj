-- B83 (design 03 §4.11; 05 M51, M54, M55): a member reads their own test wallet: balance, held seats, history.
-- Pretend money, demo members only. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(19);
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
create function pg_temp.switch(p_on boolean) returns void
language sql volatile as $$
  update public.app_settings set value = to_jsonb(p_on) where key = 'wallet.enabled'
$$;
create function pg_temp.hold(p_n integer) returns wallet.wallet_holds
language sql stable as $$ select h from wallet.wallet_holds as h where h.booking_id = pg_temp.b(p_n) $$;
create function pg_temp.as_member(p_code text) returns void
language sql volatile as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_code), 'role', 'authenticated')::text, true)
$$;
create function pg_temp.wallet() returns text
language sql volatile as $$
  select concat_ws('/', s ->> 'eligible', s ->> 'paid_rides', s ->> 'available_minor', s ->> 'held_minor')
  from (select public.get_wallet_summary() as s) as x
$$;
create function pg_temp.lines() returns text
language sql volatile as $$
  select coalesce(string_agg((e ->> 'kind') || ':' || (e ->> 'amount_minor'), ',' order by n), '')
  from jsonb_array_elements(public.list_wallet_history() -> 'items') with ordinality as x (e, n)
$$;

-- Three confirmed seats at $1.65.
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
  window_end_at, edit_seq_seen)
select pg_temp.b(v.n), t.id, pg_temp.uid(v.code), t.driver_id, 'confirmed', 'Jounieh highway exit', t.departure_at,
  t.window_end_at, t.edit_seq
from public.trips as t, (values (4, 'U-CXL'), (5, 'U-BLK')) as v (n, code)
where t.id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set price_locked_minor = 165 where id in (pg_temp.b(1), pg_temp.b(4), pg_temp.b(5));

update public.profiles set is_demo = true where id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select pg_temp.as_member('U-ACC');
select is(pg_temp.wallet(), 'false/false/0/0', 'with the extra off there is no wallet');
update public.app_settings set value = 'true'::jsonb where key = 'features.wallet';
select is(pg_temp.wallet(), 'true/false/2000/0', 'a demo member starts with $20, before any account exists');
select is((select count(*)::integer from wallet.wallet_accounts where owner_id = pg_temp.uid('U-ACC')), 0,
  'and reading writes nothing');
select pg_temp.as_member('U-CXL');
select is(pg_temp.wallet(), 'false/false/0/0', 'a member who is not a demo member has none');

select pg_temp.switch(true);
select private.wallet_hold(pg_temp.b(1));
select pg_temp.as_member('U-ACC');
select is(pg_temp.wallet(), 'true/true/1835/165', 'held money is shown apart');
select is((select string_agg(concat_ws('|', h ->> 'booking_id' = pg_temp.b(1)::text, h ->> 'amount_minor',
    h ->> 'state', h ->> 'driver_name' is not null, h ->> 'departure_at' is not null, h ->> 'campus_code' is not null), ',')
  from jsonb_array_elements(public.list_wallet_holds()) as h), 't|165|held|t|t|t', 'the held seat, with its ride');
select is(pg_temp.lines(), 'topup_credit:2000', 'setting money aside is not a line of the history');
create function pg_temp.name_shown() returns boolean
language sql volatile as $$ select public.list_wallet_holds() -> 0 ->> 'driver_name' is not null $$;
savepoint seen;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(pg_temp.name_shown(), false, 'no name across a block');
rollback to savepoint seen;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.name_shown(), false, 'a suspended member sees their money, not the driver''s name');
rollback to savepoint seen;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.name_shown(), false, 'a suspended driver is not named');
update public.profile_private set account_status = 'banned', suspended_until = null where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.name_shown(), false, 'nor a banned one');
update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.name_shown(), false, 'nor one being deleted');
rollback to savepoint seen;
select pg_temp.as_member('U-DRV');
select is(public.list_wallet_holds(), '[]'::jsonb, 'the driver sees no hold of the passenger''s');

select private.wallet_settle((pg_temp.hold(1)).id, 100, 'arrival');
select is(pg_temp.lines(), 'release:100,topup_credit:2000', 'the driver sees the pay, newest first');
select pg_temp.as_member('U-ACC');
select is(pg_temp.lines(), 'release:-100,topup_credit:2000', 'the passenger sees what was paid');
select is(pg_temp.wallet(), 'true/true/1900/0', 'and the rest back');
select is((public.list_wallet_history() -> 'items' -> 0 ->> 'trip_id'), 'a2800000-0000-4000-8000-000000000001',
  'a line of a ride names its trip');
select is((public.list_wallet_history((public.list_wallet_history() -> 'items' -> 0 ->> 'id')::bigint)
  -> 'items' -> 0 ->> 'kind'), 'topup_credit', 'the next page starts after the cursor');
select is(public.list_wallet_history() ->> 'next_cursor', null, 'and a short page has no next one');

select * from finish();
rollback;
