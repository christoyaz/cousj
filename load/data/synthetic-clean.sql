-- B101 part 2: removes what synthetic-trips.sql made (the `@load.test` members and their trips), local database only.
\set ON_ERROR_STOP on
begin;
delete from public.trips where driver_id in (select id from auth.users where email like '%@load.test');
delete from auth.users where email like '%@load.test';
commit;
