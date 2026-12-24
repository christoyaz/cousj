-- B41 staff-alert gap, the second older low (design 03 §6, 06 §12): private.job_core_invariants tells staff.core_invariants_red
-- to admins in good standing the way every staff check decides (private.has_role): a banned or suspended admin who still holds
-- the role row, and an admin whose account deletion is scheduled, are told nothing; an admin in good standing is, and a
-- moderator never is. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(10);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.alerts(p_code text) returns bigint
language sql stable as $$
  select count(*) from public.notifications as n
  where n.user_id = pg_temp.uid(p_code) and n.type = 'staff.core_invariants_red'
$$;

-- The fixture's live session is ended first (as test 49 does): the run is on a far date.
alter table public.live_sessions disable trigger user;
update public.live_sessions set ended_at = now(), end_reason = 'cap' where ended_at is null;
alter table public.live_sessions enable trigger user;

-- A driver whose deletion is scheduled still counts as an active member while a trip of theirs runs (a driver mid-trip can
-- finish, decided 23 Dec), so private.is_active_member says yes; private.has_role says no, as for every staff call.
set local session_replication_role = replica;
update public.trips set status = 'in_progress', started_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;

-- Admins: ADM is in good standing (the fixture). U-BAN (banned) and U-SUS (suspended) still hold a role row, as a sanction
-- does not delete it; U-PAST is an admin whose account deletion is scheduled. MOD is a moderator.
insert into public.user_roles (user_id, role, granted_by, reason) values
  (pg_temp.uid('U-BAN'), 'admin', pg_temp.uid('ADM'), 'a banned admin, for the core-alert tests'),
  (pg_temp.uid('U-SUS'), 'admin', pg_temp.uid('ADM'), 'a suspended admin, for the core-alert tests'),
  (pg_temp.uid('U-PAST'), 'admin', pg_temp.uid('ADM'), 'an admin whose deletion is scheduled'),
  (pg_temp.uid('U-DRV'), 'admin', pg_temp.uid('ADM'), 'an admin whose deletion is scheduled, with a trip running');
update public.profile_private set deletion_requested_at = now()
where user_id in (pg_temp.uid('U-PAST'), pg_temp.uid('U-DRV'));

-- Crafted drift (the seat counter of T1 says two seats, one live booking), as in test 49.
alter table public.trips disable trigger user;
update public.trips set seats_booked = 2 where id = 'a2800000-0000-4000-8000-000000000001';
alter table public.trips enable trigger user;

select is(private.job_core_invariants('2027-06-28 05:15+03'::timestamptz), 1, 'a seat counter drift is one kind found');
select is(pg_temp.alerts('ADM'), 1::bigint, 'the admin in good standing is alerted');
select is(pg_temp.alerts('MOD'), 0::bigint, 'a moderator is not alerted');
select is(pg_temp.alerts('U-BAN'), 0::bigint, 'a banned admin who still holds the role row is told nothing');
select is(pg_temp.alerts('U-SUS'), 0::bigint, 'a suspended admin is told nothing');
select is(pg_temp.alerts('U-PAST'), 0::bigint, 'an admin whose deletion is scheduled is told nothing');
select is(pg_temp.alerts('U-DRV'), 0::bigint, 'an admin whose deletion is scheduled is told nothing, even with a trip running');
select is((select count(*) from public.notifications as n where n.type = 'staff.core_invariants_red'), 1::bigint,
  'exactly one alert: the admin in good standing');
select is(private.has_role(pg_temp.uid('ADM'), 'admin') and not private.has_role(pg_temp.uid('U-PAST'), 'admin')
  and not private.has_role(pg_temp.uid('U-DRV'), 'admin'), true,
  'the control: ADM holds the staff power, the scheduled-deletion admins do not');
select is(private.is_active_member(pg_temp.uid('U-DRV')), true,
  'the control: the mid-trip driver still counts as an active member, which is why is_active_member is not enough');

select * from finish();
rollback;
