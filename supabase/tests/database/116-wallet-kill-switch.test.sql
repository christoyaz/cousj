-- B87 first part, extra X6 (design 03 §3.19, 06 §9.15, DL-15): the kill switch of paid rides, the only way an admin
-- turns wallet.enabled on or off. Who may call it is also the generated matrix (supabase/tests/rpc/). Fictitious
-- people and pretend money; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(22);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- One switch as a persona: its result, or {message, detail} when it raises. The owner again afterwards.
create function pg_temp.switch(p_on boolean, p_confirm text, p_code text default 'ADM',
  p_reason text default 'matrix check of the wallet switch', p_stale boolean default false) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code, p_stale, false);
    v := public.admin_set_wallet_enabled(p_on, p_reason, p_confirm);
  exception when others then
    get stacked diagnostics v_message = message_text, v_detail = pg_exception_detail;
    v := jsonb_build_object('message', v_message, 'detail', case when v_detail ~ '^[{]' then v_detail::jsonb end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.refusal(p jsonb) returns text
language sql immutable as $$ select (p ->> 'message') || coalesce(':' || (p -> 'detail' ->> 'rule'), '') $$;
create function pg_temp.enabled() returns text
language sql stable as $$ select s.value::text from public.app_settings as s where s.key = 'wallet.enabled' $$;
create function pg_temp.feature(p_key text, p_on boolean) returns void
language sql volatile as $$ update public.app_settings set value = to_jsonb(p_on) where key = p_key $$;
create function pg_temp.audits(p_action text) returns integer
language sql stable as $$ select count(*)::integer from private.audit_log as a where a.action = p_action $$;

-- Turning it on: both features first, the typed words, a reason and a fresh sign-in.
select is(pg_temp.refusal(pg_temp.switch(true, 'PAID RIDES ON')), 'invalid_input:pricing_off',
  'no paid rides while seats have no price');
select pg_temp.feature('features.pricing', true);
select is(pg_temp.refusal(pg_temp.switch(true, 'PAID RIDES ON')), 'invalid_input:wallet_off',
  'nor while the wallet itself is off');
select pg_temp.feature('features.wallet', true);
select is(pg_temp.refusal(pg_temp.switch(true, 'PAID RIDES OFF')), 'invalid_input:mismatch',
  'the words typed must be the ones for turning on');
select is(pg_temp.refusal(pg_temp.switch(true, 'PAID RIDES ON', p_reason => 'short')), 'reason_required',
  'and a reason of 10 characters');
select is(pg_temp.refusal(pg_temp.switch(true, 'PAID RIDES ON', p_stale => true)), 'reauth_required',
  'and a fresh sign-in');
select is(pg_temp.refusal(pg_temp.switch(true, 'PAID RIDES ON', 'MOD')), 'forbidden', 'and an admin, not a moderator');
select is(pg_temp.enabled(), 'false', 'none of these turned it on');

select is(pg_temp.switch(true, 'PAID RIDES ON') - 'version', '{"enabled": true, "holds_returned": 0}'::jsonb,
  'an admin turns paid rides on');
select is(pg_temp.enabled() || ' ' || pg_temp.audits('wallet.kill_switch_on'), 'true 1', 'saved and audited once');
select is(pg_temp.refusal(pg_temp.switch(true, 'PAID RIDES ON')), 'invalid_input:no_change', 'on twice is refused');

-- A held seat.
update public.profiles set is_demo = true where id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
update public.bookings set price_locked_minor = 165 where id = 'a3300000-0000-4000-8000-000000000001';
select isnt(private.wallet_hold('a3300000-0000-4000-8000-000000000001'), null, 'a seat price is set aside');

-- Turning it off. The passenger had blocked the admin: they are told all the same (03 §3.19 step 5).
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('ADM'));
select is(pg_temp.refusal(pg_temp.switch(false, 'PAID RIDES ON')), 'invalid_input:mismatch',
  'turning off asks its own words');
select is(pg_temp.switch(false, 'PAID RIDES OFF') - 'version', '{"enabled": false, "holds_returned": 1}'::jsonb,
  'turned off, the held money goes back');
select is((select h.status::text || ' ' || h.returned_minor from wallet.wallet_holds as h
  where h.booking_id = 'a3300000-0000-4000-8000-000000000001'), 'settled 165', 'all of it');
select is((select b.status::text from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'confirmed', 'and the seat stays booked');
select is((select a.diff ->> 'holds_returned' from private.audit_log as a where a.action = 'wallet.kill_switch_off'),
  '1', 'the audit row says how many');
select is((select count(*)::integer from public.notifications as n
  where n.type = 'wallet.disabled' and n.user_id = pg_temp.uid('U-ACC')), 1, 'and the passenger is told');
select is(pg_temp.switch(false, 'PAID RIDES OFF') ->> 'holds_returned', '0', 'off again is never refused');

-- Books that do not add up keep it off.
set local session_replication_role = replica; -- past the ledger's own guard, to fake a break
update wallet.wallet_accounts set balance_minor = balance_minor + 1
where owner_id = pg_temp.uid('U-ACC') and kind = 'user_available';
set local session_replication_role = origin;
select is(pg_temp.refusal(pg_temp.switch(true, 'PAID RIDES ON')), 'invalid_input:invariants_red',
  'no paid rides while a wallet check fails');
select is(pg_temp.enabled(), 'false', 'it stays off');

-- The settings screen cannot go around it.
select is((select s.editable from public.app_settings as s where s.key = 'wallet.enabled'), false,
  'the settings save cannot change wallet.enabled');
select is((select s.editable from public.app_settings as s where s.key = 'features.wallet'), false,
  'nor features.wallet');

select * from finish();
rollback;
