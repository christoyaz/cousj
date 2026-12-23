-- B41 part 3 (design 06 §9.5, Sanctions and Reports blocks): admin_get_user returns the member's report links and their
-- moderation rows. `reports.received_recent` and `reports.filed_recent` are the 20 newest reports the member is the target
-- or the reporter of (id, category, status, created_at), leaving out any report the caller is a party to
-- (private.is_report_party, as the counts do). `sanctions` is the 50 newest moderation_actions rows against the member:
-- id, action, suspend_days, starts_at, ends_at, created_at, lifts_action_id, lifted, the actor as a chip and the reason,
-- and the reason, both withheld (null) on the caller's own page and when the decision closed a report the caller is a party to. Fictitious personas only;
-- everything rolls back.
-- Fixtures: RP1 (U-ACC reported U-DRV, MOD took it), MA1 (MOD's 7-day suspension of U-SUS), MA2 (ADM's ban of U-BAN).
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(52);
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
-- The DTO of one member as one staff persona reads it.
create function pg_temp.detail(p_caller text, p_target text) returns jsonb language sql as $$
  select pg_temp.run_as(p_caller, format('select public.admin_get_user(%L::uuid)', pg_temp.uid(p_target))) $$;
create function pg_temp.keys(j jsonb) returns setof text
language plpgsql as $$
declare
  e record;
begin
  if jsonb_typeof(j) = 'object' then
    for e in select f.key, f.value from jsonb_each(j) as f loop
      return next e.key;
      return query select * from pg_temp.keys(e.value);
    end loop;
  elsif jsonb_typeof(j) = 'array' then
    for e in select a.value from jsonb_array_elements(j) as a loop
      return query select * from pg_temp.keys(e.value);
    end loop;
  end if;
end;
$$;

-- Report links: the fixture report RP1 (U-ACC -> U-DRV).
select is(pg_temp.detail('MOD', 'U-DRV') #>> '{reports,received_recent,0,id}', 'a3900000-0000-4000-8000-000000000001',
  'the target''s page links the report filed against them');
select is(pg_temp.detail('MOD', 'U-DRV') #>> '{reports,received_recent,0,status}', 'in_review', 'with its status');
select is(pg_temp.detail('MOD', 'U-DRV') #>> '{reports,received_recent,0,category}', 'asked_for_cash_or_fare', 'and its category');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.detail('MOD', 'U-DRV') #> '{reports,received_recent,0}') as k),
  array['category', 'created_at', 'id', 'status'], 'a link row carries those four keys and nothing else (no note, no evidence, no people)');
select is(pg_temp.detail('MOD', 'U-ACC') #>> '{reports,filed_recent,0,id}', 'a3900000-0000-4000-8000-000000000001',
  'the reporter''s page links the report they filed');
select is(pg_temp.detail('MOD', 'U-DRV') #> '{reports,filed_recent}', '[]'::jsonb, 'a member who filed nothing has an empty list');
select is(pg_temp.detail('MOD', 'U-DRV') #>> '{reports,received}', '1', 'the count is as before');

-- A report the caller is a party to: MOD filed RP2 against U-REQ. MOD sees neither the link nor the count; ADM sees both.
insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, note, evidence)
select 'a3900000-0000-4000-8000-0000000000f2', m.user_id, 'member', t.user_id, 'asked_for_cash_or_fare', 'profile',
  'Fictitious note.', jsonb_build_object('schema', 1)
from tests.personas as m, tests.personas as t where m.code = 'MOD' and t.code = 'U-REQ';
select is(pg_temp.detail('MOD', 'U-REQ') #> '{reports,received_recent}', '[]'::jsonb, 'a party never gets the link (target side)');
select is(pg_temp.detail('MOD', 'U-REQ') #>> '{reports,received}', '0', 'nor the count');
select is(pg_temp.detail('MOD', 'MOD') #> '{reports,filed_recent}', '[]'::jsonb, 'the reporter''s own page leaves out their filed report (reporter side)');
select is(pg_temp.detail('ADM', 'U-REQ') #>> '{reports,received_recent,0,id}', 'a3900000-0000-4000-8000-0000000000f2',
  'an admin who is not a party gets it');
select is(pg_temp.detail('ADM', 'MOD') #>> '{reports,filed_recent,0,id}', 'a3900000-0000-4000-8000-0000000000f2', 'on both sides');

-- The cap and the order: 22 reports on U-INV, newest first, the 20 newest listed, the count still 22.
insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, note, evidence, created_at)
select ('a3900000-0000-4000-8000-0000000001' || lpad(g::text, 2, '0'))::uuid, a.user_id, 'member', t.user_id,
  'asked_for_cash_or_fare', 'profile', 'Fictitious note.', jsonb_build_object('schema', 1), now() - make_interval(hours => g)
from tests.personas as a, tests.personas as t, generate_series(1, 22) as g where a.code = 'U-ACC' and t.code = 'U-INV';
select is(jsonb_array_length(pg_temp.detail('MOD', 'U-INV') #> '{reports,received_recent}'), 20, 'at most 20 links');
select is(pg_temp.detail('MOD', 'U-INV') #>> '{reports,received}', '22', 'the count is the whole');
select is(pg_temp.detail('MOD', 'U-INV') #>> '{reports,received_recent,0,id}', 'a3900000-0000-4000-8000-000000000101', 'newest first');

-- Sanctions: MA1 (MOD's suspension of U-SUS) and MA2 (ADM's ban of U-BAN).
select is(jsonb_array_length(pg_temp.detail('MOD', 'U-SUS') -> 'sanctions'), 1, 'the suspended member has one row');
select is(pg_temp.detail('MOD', 'U-SUS') #>> '{sanctions,0,id}', 'a4000000-0000-4000-8000-000000000001', 'its id');
select is(pg_temp.detail('MOD', 'U-SUS') #>> '{sanctions,0,action}', 'suspend', 'its action');
select is(pg_temp.detail('MOD', 'U-SUS') #>> '{sanctions,0,suspend_days}', '7', 'its length');
select is(pg_temp.detail('MOD', 'U-SUS') #>> '{sanctions,0,actor,display_name}', 'Lina Fares', 'its actor is a chip');
select is(pg_temp.detail('MOD', 'U-SUS') #>> '{sanctions,0,reason}', 'Repeated rude messages to a co-passenger.', 'its reason is staff-visible');
select is(pg_temp.detail('MOD', 'U-SUS') #>> '{sanctions,0,lifted}', 'false', 'it stands');
select is(pg_temp.detail('MOD', 'U-BAN') #>> '{sanctions,0,action}', 'ban', 'a ban is listed');
select is(pg_temp.detail('MOD', 'U-ACC') -> 'sanctions', '[]'::jsonb, 'a member with no action has an empty list');
select ok(not exists (select 1 from pg_temp.keys(pg_temp.detail('ADM', 'U-SUS')) as k
    where k in ('user_message', 'report_ids', 'content_ref', 'moderator_id', 'client_request_id', 'trip_id')),
  'a row holds no user message, no report ids, no content ref, no raw moderator id (the actor is a chip)');

-- A lift: a new row; the suspension reads lifted, the lift row points at it, newest first.
insert into public.moderation_actions (id, target_user_id, moderator_id, action, lifts_action_id, starts_at, created_at, reason)
select 'a4000000-0000-4000-8000-0000000000a1', t.user_id, m.user_id, 'lift', 'a4000000-0000-4000-8000-000000000001', now(),
  now() + interval '1 minute',
  'The appeal was upheld.'
from tests.personas as t, tests.personas as m where t.code = 'U-SUS' and m.code = 'ADM';
select is(pg_temp.detail('MOD', 'U-SUS') #>> '{sanctions,0,id}', 'a4000000-0000-4000-8000-0000000000a1', 'the lift is the newest row');
select is(pg_temp.detail('MOD', 'U-SUS') #>> '{sanctions,0,lifts_action_id}', 'a4000000-0000-4000-8000-000000000001', 'it names what it lifts');
select is(pg_temp.detail('MOD', 'U-SUS') #>> '{sanctions,1,lifted}', 'true', 'and the suspension now reads lifted');

-- The reason is withheld from a caller who is a party to a report the decision closed (ADM still reads it).
insert into public.moderation_actions (id, target_user_id, moderator_id, action, starts_at, reason, report_ids)
select 'a4000000-0000-4000-8000-0000000000b1', t.user_id, m.user_id, 'warn', now(), 'Fictitious, closes the report MOD filed.',
  array['a3900000-0000-4000-8000-0000000000f2']::uuid[]
from tests.personas as t, tests.personas as m where t.code = 'U-REQ' and m.code = 'ADM';
select is(pg_temp.detail('MOD', 'U-REQ') #>> '{sanctions,0,action}', 'warn', 'the row itself is listed for a party');
select is(pg_temp.detail('MOD', 'U-REQ') #> '{sanctions,0,reason}', 'null'::jsonb, 'but its reason is null for the party to the closed report');
select is(pg_temp.detail('ADM', 'U-REQ') #>> '{sanctions,0,reason}', 'Fictitious, closes the report MOD filed.', 'and shown to a caller who is not');
select is(pg_temp.detail('MOD', 'U-REQ') #> '{sanctions,0,actor}', 'null'::jsonb, 'nor does the party learn who decided it (the actor is null too)');
select is(pg_temp.detail('ADM', 'U-REQ') #>> '{sanctions,0,actor,display_name}', 'Joseph Chahine', 'while a caller who is not a party reads the actor');

-- A lift row carries no report_ids of its own: it takes those of the row it lifts. ADM lifts the warn that closed MOD's report on U-REQ;
-- MOD still reads neither the lift's reason nor its actor, ADM reads both.
insert into public.moderation_actions (id, target_user_id, moderator_id, action, lifts_action_id, starts_at, created_at, reason)
select 'a4000000-0000-4000-8000-0000000000b2', t.user_id, m.user_id, 'lift', 'a4000000-0000-4000-8000-0000000000b1', now(),
  now() + interval '2 minutes', 'Lifted: the cash report was mistaken.'
from tests.personas as t, tests.personas as m where t.code = 'U-REQ' and m.code = 'ADM';
select is(pg_temp.detail('MOD', 'U-REQ') #>> '{sanctions,0,action}', 'lift', 'the lift row is listed for the party');
select is(pg_temp.detail('MOD', 'U-REQ') #> '{sanctions,0,reason}', 'null'::jsonb, 'with no reason (the report of the row it lifts)');
select is(pg_temp.detail('MOD', 'U-REQ') #> '{sanctions,0,actor}', 'null'::jsonb, 'and no actor');
select is(pg_temp.detail('ADM', 'U-REQ') #>> '{sanctions,0,reason}', 'Lifted: the cash report was mistaken.', 'an admin who is not a party reads the lift reason');
-- Accepted residual (decisions log): the null reason on another member's page tells a party that a decision closed a report of theirs.
select is(pg_temp.detail('MOD', 'U-REQ') #>> '{sanctions,1,lifted}', 'true', 'and the warn it lifts reads lifted (the action and its dates are not masked)');

-- A staff member on their own page: ADM warns MOD from the member page (no report). The row is there, the reason and the
-- actor are not (a member never reads the internal reason or the moderator, 02 §6.7.3); ADM still reads both.
insert into public.moderation_actions (id, target_user_id, moderator_id, action, starts_at, reason)
select 'a4000000-0000-4000-8000-0000000000c1', t.user_id, m.user_id, 'warn', now(), 'Fictitious internal note about this moderator.'
from tests.personas as t, tests.personas as m where t.code = 'MOD' and m.code = 'ADM';
select is(pg_temp.detail('MOD', 'MOD') #>> '{sanctions,0,action}', 'warn', 'on their own page a staff member sees the row');
select is(pg_temp.detail('MOD', 'MOD') #> '{sanctions,0,reason}', 'null'::jsonb, 'without the internal reason');
select is(pg_temp.detail('MOD', 'MOD') #> '{sanctions,0,actor}', 'null'::jsonb, 'and without who decided it');
select is(pg_temp.detail('ADM', 'MOD') #>> '{sanctions,0,reason}', 'Fictitious internal note about this moderator.', 'an admin reads the reason on a moderator''s page');
select is(pg_temp.detail('ADM', 'MOD') #>> '{sanctions,0,actor,display_name}', 'Joseph Chahine', 'and the actor');

-- An actor whose profile is gone shows as null; the cap of 50.
insert into public.moderation_actions (id, target_user_id, moderator_id, action, starts_at, created_at, reason)
select ('a4000000-0000-4000-8000-0000000002' || lpad(g::text, 2, '0'))::uuid, t.user_id,
  case when g = 52 then 'ffffffff-ffff-4fff-8fff-ffffffffffff'::uuid else m.user_id end, 'warn', now(), now() - make_interval(hours => 60 - g),
  'Fictitious warning ' || g
from tests.personas as t, tests.personas as m, generate_series(1, 52) as g where t.code = 'U-NEW' and m.code = 'MOD';
select is(jsonb_array_length(pg_temp.detail('MOD', 'U-NEW') -> 'sanctions'), 50, 'at most 50 rows');
select is(pg_temp.detail('MOD', 'U-NEW') #>> '{sanctions,0,reason}', 'Fictitious warning 52', 'newest first');
select is(pg_temp.detail('MOD', 'U-NEW') #> '{sanctions,0,actor}', 'null'::jsonb, 'an actor with no profile is null, not an error');

-- The category the member is shown (S0-82): staff read it on each row, under the same mask as the reason.
insert into public.moderation_actions (id, target_user_id, moderator_id, action, suspend_days, starts_at, ends_at, reason, reason_code)
select 'a4000000-0000-4000-8000-0000000000c2', t.user_id, m.user_id, 'suspend', 7, now(), now() + interval '7 days',
  'Fictitious note with a category.', 'harassment'
from tests.personas as t, tests.personas as m where t.code = 'MOD' and m.code = 'ADM';
create function pg_temp.sanction(caller text, target text, wanted uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(pg_temp.detail(caller, target) -> 'sanctions') as e where e ->> 'id' = wanted::text
$$;
select is(pg_temp.sanction('ADM', 'MOD', 'a4000000-0000-4000-8000-0000000000c2') ->> 'reason_code', 'harassment',
  'an admin reads the category');
select is(pg_temp.sanction('MOD', 'MOD', 'a4000000-0000-4000-8000-0000000000c2') -> 'reason_code', 'null'::jsonb,
  'masked on the caller''s own page');
select is(pg_temp.sanction('ADM', 'MOD', 'a4000000-0000-4000-8000-0000000000c2') ? 'reason_code', true, 'the key is there');
insert into public.moderation_actions (id, target_user_id, moderator_id, action, reason)
select 'a4000000-0000-4000-8000-0000000000c3', t.user_id, m.user_id, 'warn', 'Fictitious warning.'
from tests.personas as t, tests.personas as m where t.code = 'MOD' and m.code = 'ADM';
select is(pg_temp.sanction('ADM', 'MOD', 'a4000000-0000-4000-8000-0000000000c3') -> 'reason_code', 'null'::jsonb,
  'a warning has none');

insert into public.moderation_actions (id, target_user_id, moderator_id, action, suspend_days, starts_at, ends_at, reason, reason_code, report_ids)
select 'a4000000-0000-4000-8000-0000000000c4', t.user_id, m.user_id, 'suspend', 7, now(), now() + interval '7 days',
  'Fictitious note on a report.', 'harassment', array['a3900000-0000-4000-8000-0000000000f2']::uuid[]
from tests.personas as t, tests.personas as m where t.code = 'U-REQ' and m.code = 'ADM';
select is(pg_temp.sanction('MOD', 'U-REQ', 'a4000000-0000-4000-8000-0000000000c4') -> 'reason_code', 'null'::jsonb,
  'a party to the report the decision closed does not read the category');
select is(pg_temp.sanction('ADM', 'U-REQ', 'a4000000-0000-4000-8000-0000000000c4') ->> 'reason_code', 'harassment',
  'someone who is no party reads it');

select * from finish();
rollback;
