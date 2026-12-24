-- B41 staff-alert gap (design 03 §1.7 as amended, 06 §12): private.emit skips a recipient who has blocked the
-- actor, but a staff event (staff.*) is never muted: an admin who blocked the member that opened a dispute or
-- granted a role still gets the alert, in the inbox and as a push (the report alerts already got through, since
-- their callers clear the claims; they are covered here at the emit boundary all the same). Every other event keeps the
-- rule, and nobody is told about their own action. Fictitious people only (08 §7.1); everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(12);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Emits as an actor (null = nobody signed in) to a recipient and clears the claims again.
create function pg_temp.emit_by(p_actor text, p_event text, p_to text, p_key text) returns void
language plpgsql
as $$
begin
  perform pg_catalog.set_config('request.jwt.claims',
    case when p_actor is null then '' else json_build_object('sub', pg_temp.uid(p_actor))::text end, true);
  perform private.emit(p_event, pg_temp.uid(p_to), '{}', p_key);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
end;
$$;

create function pg_temp.inbox(p_key text) returns bigint
language sql stable as $$ select count(*) from public.notifications as n where n.dedupe_key = p_key $$;
create function pg_temp.pushes(p_key text) returns bigint
language sql stable as $$ select count(*) from private.notification_outbox as o where o.dedupe_key = p_key $$;

-- U-DRV blocked U-BLK (the personas fixture). U-DRV has a push token.
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-DRV'), 'ExponentPushToken[b41-gap-drv]', 'android', '1.0.0');

-- The control: an ordinary event still skips a recipient who blocked the actor, and the actor themselves.
select pg_temp.emit_by('U-BLK', 'request.created', 'U-DRV', 'b41gap:plain:blocked');
select is(pg_temp.inbox('b41gap:plain:blocked'), 0::bigint, 'an ordinary event never reaches a member who blocked the actor');
select pg_temp.emit_by('U-DRV', 'request.created', 'U-DRV', 'b41gap:plain:self');
select is(pg_temp.inbox('b41gap:plain:self'), 0::bigint, 'nobody is told about their own action');

-- The gap: every staff event reaches a recipient who blocked the actor.
select pg_temp.emit_by('U-BLK', 'staff.report_new', 'U-DRV', 'b41gap:report_new');
select is(pg_temp.inbox('b41gap:report_new'), 1::bigint, 'staff.report_new reaches an admin who blocked the reporter');
select pg_temp.emit_by('U-BLK', 'staff.contest_new', 'U-DRV', 'b41gap:contest_new');
select is(pg_temp.inbox('b41gap:contest_new'), 1::bigint, 'staff.contest_new reaches a staff member who blocked the member who contested');
select pg_temp.emit_by('U-BLK', 'staff.admin_granted', 'U-DRV', 'b41gap:admin_granted');
select is(pg_temp.inbox('b41gap:admin_granted'), 1::bigint, 'staff.admin_granted reaches an admin who blocked the granting admin');
select pg_temp.emit_by('U-BLK', 'staff.report_escalated', 'U-DRV', 'b41gap:escalated');
select is(pg_temp.inbox('b41gap:escalated'), 1::bigint, 'staff.report_escalated reaches an admin who blocked the escalating moderator');
select is(pg_temp.pushes('b41gap:report_new'), 1::bigint, 'and the push is queued too, not only the inbox row');

-- The exceptions stay: a staff event is still never sent to the actor about their own action, and the same
-- alert twice is still one row (03 RC-22).
select pg_temp.emit_by('U-DRV', 'staff.admin_granted', 'U-DRV', 'b41gap:self');
select is(pg_temp.inbox('b41gap:self'), 0::bigint, 'a staff event is still never sent to the actor about their own action');
select pg_temp.emit_by('U-BLK', 'staff.report_new', 'U-DRV', 'b41gap:report_new');
select is(pg_temp.inbox('b41gap:report_new'), 1::bigint, 'the same alert again writes no second row');

-- Every staff alert type of the catalogue is covered, not only the four above.
select pg_temp.emit_by('U-BLK', t, 'U-DRV', 'b41gap:all:' || t)
  from unnest(array['staff.report_new', 'staff.report_escalated', 'staff.contest_new', 'staff.admin_granted',
    'staff.fuel_price_pending', 'staff.release_blocked', 'staff.wallet_invariants_red',
    'staff.core_invariants_red']) as t;
select is((select count(*) from public.notifications as n where n.dedupe_key like 'b41gap:all:staff.%'), 8::bigint,
  'all eight staff alert types of the catalogue reach a recipient who blocked the actor');

-- Both rules together (B43 part 1b): a staff member whose deletion is scheduled (no trip of theirs running) still gets the alert in
-- the inbox, whoever they blocked, but no push; before the request the same alert did queue a push.
select is(pg_temp.pushes('b41gap:report_new'), 1::bigint, 'before the request the alert queued a push');
update public.profile_private set deletion_requested_at = now() where user_id = pg_temp.uid('U-DRV');
select pg_temp.emit_by('U-BLK', 'staff.report_new', 'U-DRV', 'b41gap:scheduled');
select is(pg_temp.inbox('b41gap:scheduled') || ':' || pg_temp.pushes('b41gap:scheduled'), '1:0',
  'with a deletion scheduled the alert is in the inbox, even from a member they blocked, and sends no push');

select * from finish();
rollback;
