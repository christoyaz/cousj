-- B43 part 5b (the coordinator's ask, 24 Dec 2026): the deletion must cover every table that carries a member. Two lists are pinned,
-- and each fails the moment a table or column joins or leaves them, so the next table with a member column cannot slip past
-- svc.delete_account unseen (the extras: notification preferences, vehicles and their photos, ratings):
--  1. every foreign key from public or private to public.profiles or auth.users, with what a delete of the member does to it: all
--     cascade or set null (a restrict would stop the deletion), and the list is the one 83 and 84 prove on rows;
--  2. every uuid column named like a member reference that has NO foreign key to a member: each is purged by svc.delete_account, or
--     kept by design (audit rows, consent proof, arrival and change trails, moderation actions: ids only, 02 §6), see 83's id scan.
-- The price tables' decided_by and pricing_settings.created_by (B69) are set null; 83-price-tables and
-- 84-pricing-settings prove that their guards let it happen.
-- A new table with a member column: add its line below, say how the deletion handles it (a cascade or set null already does; a column
-- with no key needs a line in svc.delete_account), and add a case to 83 that holds a row of it. Fictitious data only.
begin;
select plan(3);

select is((select coalesce(array_agg(x order by x), '{}') from (
    select k.conrelid::regclass::text || '.' || (select a.attname from pg_catalog.pg_attribute as a where a.attrelid = k.conrelid and a.attnum = k.conkey[1])
        || ' ' || case k.confdeltype when 'c' then 'cascade' when 'n' then 'set null' else 'BLOCKS' end as x
    from pg_catalog.pg_constraint as k
    where k.contype = 'f' and k.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
      and k.connamespace in ('public'::regnamespace, 'private'::regnamespace)) as q),
  array[
  'app_settings.updated_by set null',
  'attestations.user_id cascade',
  'blocks.blocked_id cascade',
  'blocks.blocker_id cascade',
  'bookings.driver_id set null',
  'bookings.passenger_id set null',
  'conversation_members.member_id cascade',
  'conversations.driver_id set null',
  'conversations.passenger_id set null',
  'data_exports.user_id cascade',
  'disputes.against_user_id set null',
  'disputes.opened_by set null',
  'disputes.resolved_by set null',
  'electricity_prices.decided_by set null',
  'fuel_prices.decided_by set null',
  'fx_rates.decided_by set null',
  'holidays.created_by set null',
  'legal_documents.created_by set null',
  'live_sessions.driver_id set null',
  'messages.sender_id cascade',
  'notification_preferences.member_id cascade',
  'notifications.user_id cascade',
  'passenger_requests.passenger_id cascade',
  'pricing_settings.created_by set null',
  'private.home_points.user_id cascade',
  'private.identity_links.user_id cascade',
  'private.session_sso.user_id cascade',
  'profile_private.user_id cascade',
  'profiles.id cascade',
  'push_tokens.user_id cascade',
  'ratings.ratee_id set null',
  'ratings.rater_id set null',
  'reliability_events.resolved_by set null',
  'reliability_events.user_id cascade',
  'reports.assigned_to set null',
  'reports.closed_by set null',
  'reports.reporter_id set null',
  'reports.target_user_id set null',
  'ride_requests.driver_id set null',
  'ride_requests.passenger_id set null',
  'saved_searches.member_id cascade',
  'series_bookings.driver_id set null',
  'series_bookings.passenger_id set null',
  'trip_series.driver_id cascade',
  'trip_series_exceptions.created_by set null',
  'trip_stops.owner_id set null',
  'trips.driver_id set null',
  'user_roles.granted_by set null',
  'user_roles.user_id cascade',
  'vehicles.owner_id cascade', 'vehicles.reviewed_by set null'
  ]::text[], 'every foreign key to a member is the one the deletion is proven on');

select is((select count(*) from pg_catalog.pg_constraint as k
    where k.contype = 'f' and k.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
      and k.connamespace in ('public'::regnamespace, 'private'::regnamespace) and k.confdeltype not in ('c', 'n')), 0::bigint,
  'and none of them would stop a member from being deleted');

select is((select coalesce(array_agg(x order by x), '{}') from (
    select c.table_schema || '.' || c.table_name || '.' || c.column_name as x
    from information_schema.columns as c join information_schema.tables as t using (table_schema, table_name)
    where t.table_type = 'BASE TABLE' and c.table_schema in ('public', 'private') and c.data_type = 'uuid'
      and c.column_name ~ '(user|member|passenger|driver|reporter|target|owner|author|sender|requester|actor|created_by|closed_by|assigned_to|moderator|invitee|inviter|recipient|subject|against|opener|by)(_id)?$'
      and not exists (select 1 from pg_catalog.pg_constraint as k join pg_catalog.pg_attribute as a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
        where k.contype = 'f' and k.conrelid = (c.table_schema || '.' || c.table_name)::regclass and a.attname = c.column_name
          and k.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass))) as q),
  array[
  'private.audit_log.actor_id',
  'private.idempotency_keys.user_id',
  'private.notification_outbox.recipient_id',
  'private.route_quotes.requested_by',
  'public.arrival_events.actor_id',
  'public.consents.user_id',
  'public.moderation_actions.moderator_id',
  'public.moderation_actions.target_user_id',
  'public.trip_changes.changed_by'
  ]::text[], 'every member column with no foreign key is purged by the deletion or kept by design');

select * from finish();
rollback;
