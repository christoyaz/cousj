-- B101 part 2: removes what synthetic-trips.sql and synthetic-requests.sql made (the `@load.test` members, their trips,
-- requests and quotes, and the request work list), local database only. It does not undo an accept: after a write-path
-- run (bookings, chats, audit rows) reset the database with `pnpm demo:reset --target local`. The members' consents (the
-- table is append-only and has no foreign key) stay until `demo:reset`, and each load and clean cycle adds two per member.
\set ON_ERROR_STOP on
begin;
do $guard$
begin
  if lower(btrim(coalesce(current_setting('app.env', true), ''))) not in ('', 'local', 'ci') then
    raise exception 'synthetic clean-up refused: app.env is %, this is a local-stack tool', current_setting('app.env', true);
  end if;
  if (select count(*) from public.profiles where is_demo) <> 40 then
    raise exception 'synthetic clean-up refused: this is not the 40-member demo database (run demo:reset --target local first)';
  end if;
end
$guard$;
delete from private.route_quotes where trip_id in
  (select t.id from public.trips as t join auth.users as u on u.id = t.driver_id where u.email like '%@load.test');
delete from public.ride_requests where passenger_id in (select id from auth.users where email like '%@load.test');
drop table if exists public.load_work;
drop sequence if exists public.load_work_seq;
delete from public.trips where driver_id in (select id from auth.users where email like '%@load.test');
delete from auth.users where email like '%@load.test';
commit;
