-- B40 part 6 (06 §9.5): admin_get_user returns active_action_id, the moderation action that stands against the member now:
-- an unlifted ban, else the unlifted suspension still running that ends last, else null. The console passes it to
-- admin_lift_sanction. Fictitious people only; everything rolls back.
-- MA1 (fixture): MOD's 7-day suspension of U-SUS, running. MA2: ADM's ban of U-BAN.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(11);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
-- The id of the action that stands against the persona, as MOD reads it ('none' when the key is null).
create function pg_temp.standing(p_user text) returns text language sql as $$
  select coalesce(pg_temp.run_as('MOD', format('select public.admin_get_user(%L::uuid)', pg_temp.uid(p_user))) ->> 'active_action_id', 'none') $$;
create function pg_temp.lift(p_action text) returns jsonb language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_lift_sanction(%L::uuid, ''The appeal was upheld.'')', p_action)) $$;

select is(pg_temp.standing('U-ACC'), 'none', 'a member with no sanction has no standing action');
select is(pg_temp.standing('U-SUS'), 'a4000000-0000-4000-8000-000000000001', 'a running suspension is the standing action');
select is(pg_temp.standing('U-BAN'), 'a4000000-0000-4000-8000-000000000002', 'a ban is the standing action');

-- An expired suspension and a lifted one stand for nothing.
insert into public.moderation_actions (id, target_user_id, moderator_id, action, suspend_days, starts_at, ends_at, reason)
values ('a4000000-0000-4000-8000-000000000011', pg_temp.uid('U-ACC'), pg_temp.uid('MOD'), 'suspend', 7,
  now() - interval '20 days', now() - interval '13 days', 'Fictitious, long over.');
select is(pg_temp.standing('U-ACC'), 'none', 'an expired suspension is not standing');
-- One that ends at this very instant is over too (now() does not move inside the transaction), as recompute_account_status reads it.
insert into public.moderation_actions (id, target_user_id, moderator_id, action, suspend_days, starts_at, ends_at, reason)
values ('a4000000-0000-4000-8000-000000000013', pg_temp.uid('U-ACC'), pg_temp.uid('MOD'), 'suspend', 7,
  now() - interval '7 days', now(), 'Fictitious, over this instant.');
select is(pg_temp.standing('U-ACC'), 'none', 'one that ends this instant is not standing either');

-- Two suspensions: the one that ends last. A ban over them: the ban. (After the ban is lifted the suspension stands again: 62 lifts one.)
insert into public.moderation_actions (id, target_user_id, moderator_id, action, suspend_days, starts_at, ends_at, reason)
values ('a4000000-0000-4000-8000-000000000012', pg_temp.uid('U-SUS'), pg_temp.uid('MOD'), 'suspend', 30,
  now() - interval '1 day', now() + interval '29 days', 'Fictitious, a second suspension.');
select is(pg_temp.standing('U-SUS'), 'a4000000-0000-4000-8000-000000000012', 'with two suspensions, the one that ends last');
select is(pg_temp.lift('a4000000-0000-4000-8000-000000000012') ->> 'suspended_until' is not null, true,
  'the later one is lifted (through the id the console now has)');
select is(pg_temp.standing('U-SUS'), 'a4000000-0000-4000-8000-000000000001', 'and the older one stands again');

select vault.create_secret('fictitious-test-key-fc2d', 'ban_hash_key', 'FC2d pgTAP only; rolled back');
select is(pg_temp.run_as('ADM', format('select public.admin_apply_sanction(%L::uuid, ''ban'', ''Repeated unsafe driving.'', p_reason_code => ''other'')',
    pg_temp.uid('U-SUS'))) ->> 'status', 'banned', 'a ban over the running suspension');
select isnt(pg_temp.standing('U-SUS'), 'a4000000-0000-4000-8000-000000000001', 'the ban stands in its place');
select is((select m.action::text from public.moderation_actions as m where m.id::text = pg_temp.standing('U-SUS')), 'ban', 'and it is the ban');

select * from finish();
rollback;
