-- B83, extra X6 (design 08 §20.10): the data export holds the member's own test wallet: balances, their own lines and
-- their holds, and nothing that names another member. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(8);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.wallet(p_code text) returns jsonb
language sql stable as $$ select private.export_data(pg_temp.uid(p_code)) -> 'wallet' $$;

select is(pg_temp.wallet('U-PIN'), 'null'::jsonb, 'a member with no wallet exports none');
update public.profiles set is_demo = true where id in (pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'));
select private.wallet_seed(pg_temp.uid('U-REQ'));
select private.wallet_seed(pg_temp.uid('U-DRV'));
select is((select concat_ws('|', w ->> 'available_minor', w ->> 'held_minor', w ->> 'test_mode',
    jsonb_array_length(w -> 'lines'), w -> 'lines' -> 0 ->> 'amount_minor')
  from pg_temp.wallet('U-REQ') as w), '2000|0|true|1|2000', 'the balances and the member''s own line');
select private.post_journal('hold', 'test:hold', 'booking', 'a3300000-0000-4000-8000-000000000001', jsonb_build_array(
  jsonb_build_object('account', private.wallet_account(pg_temp.uid('U-REQ'), 'user_available'), 'amount', -150),
  jsonb_build_object('account', private.wallet_account(pg_temp.uid('U-REQ'), 'user_held'), 'amount', 150)));
insert into wallet.wallet_holds (booking_id, payer_id, payee_id, held_minor)
values ('a3300000-0000-4000-8000-000000000001', pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'), 150);
select is((select concat_ws('|', h ->> 'role', h ->> 'amount_minor', h ->> 'status')
  from jsonb_array_elements(pg_temp.wallet('U-REQ') -> 'holds') as h), 'passenger|150|held', 'what the payer has held');
select is(pg_temp.wallet('U-DRV') -> 'holds', '[]'::jsonb, 'the driver sees no hold before it is settled');
select ok(position(pg_temp.uid('U-REQ')::text in pg_temp.wallet('U-DRV')::text) = 0
  and position(pg_temp.uid('U-DRV')::text in pg_temp.wallet('U-REQ')::text) = 0, 'no member is named in the other''s wallet');

-- Settled with a split: the driver reads what reached them, never what was set aside or what went back.
select private.wallet_settle(h.id, 100, 'arrival') from wallet.wallet_holds as h where h.payer_id = pg_temp.uid('U-REQ');
select is((select concat_ws('|', h ->> 'role', h ->> 'amount_minor', h ->> 'status', h -> 'returned_minor')
  from jsonb_array_elements(pg_temp.wallet('U-DRV') -> 'holds') as h), 'driver|100|settled|null',
  'the driver''s row holds their own money alone');
select is((select concat_ws('|', h ->> 'role', h ->> 'amount_minor', h ->> 'returned_minor')
  from jsonb_array_elements(pg_temp.wallet('U-REQ') -> 'holds') as h), 'passenger|150|50', 'the payer''s row has both');
select ok(position(pg_temp.uid('U-REQ')::text in pg_temp.wallet('U-DRV')::text) = 0
  and position(pg_temp.uid('U-DRV')::text in pg_temp.wallet('U-REQ')::text) = 0, 'and still no member is named');

select * from finish();
rollback;
