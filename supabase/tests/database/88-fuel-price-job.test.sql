-- B69 part 4, extra X3's hourly wake of the Edge Function fuel-price-fetch (design 04 §7.7.1; 03 §6; 08 PR-8):
-- private.job_fuel_price_fetch wakes it while features.pricing is on, from 07:00 to 22:00 in Beirut, and is a run
-- that did nothing the rest of the time. The address and the secret are made up. Everything rolls back.
begin;
select plan(18);
set local search_path = "$user", public, extensions;

-- One run at a Beirut time: what it returned, and the rows and the error of its job_runs row.
create function pg_temp.run(p_beirut text) returns text
language plpgsql volatile as $$
declare
  v_rows integer;
begin
  delete from private.job_runs where job = 'fuel-price-fetch';
  v_rows := private.job_fuel_price_fetch(p_beirut::timestamp at time zone 'Asia/Beirut');
  return (select concat_ws(' ', v_rows, r.rows, coalesce(r.error, 'ok'), case when r.finished_at is null then 'open' end)
    from private.job_runs as r where r.job = 'fuel-price-fetch');
end;
$$;
create function pg_temp.queued() returns integer
language sql volatile as $$
  select count(*)::integer from net.http_request_queue as q where q.url like '%/fuel-price-fetch'
$$;
create function pg_temp.pricing(p_value jsonb) returns void
language sql volatile as $$ update public.app_settings set value = p_value where key = 'features.pricing' $$;

select results_eq(
  $$select j.schedule, j.command, j.active from cron.job as j where j.jobname = 'fuel-price-fetch'$$,
  $$select '0 * * * *'::text, 'select private.job_fuel_price_fetch(now())'::text, true$$,
  'the job runs every hour, UTC');
select is((select s.value from public.app_settings as s where s.key = 'features.pricing'), 'false'::jsonb,
  'features.pricing is off');

-- Off: nothing leaves the host, and nothing is an error even with no address set.
delete from vault.secrets where name in ('internal_functions_url', 'internal_functions_secret');
select is(pg_temp.run('2027-01-06 12:00'), '0 0 ok', 'while pricing is off the run does nothing, and is no error');
select vault.create_secret('http://functions.example.test/functions/v1', 'internal_functions_url');
select vault.create_secret(repeat('s', 32), 'internal_functions_secret');
select is(pg_temp.run('2027-01-06 12:00'), '0 0 ok', 'nor does it with the address and the secret set');
select is(pg_temp.queued(), 0, 'nothing is sent while pricing is off');

select pg_temp.pricing('true');
select is(pg_temp.run('2027-01-06 12:00'), '1 1 ok', 'once pricing is on it wakes the function');
select is(pg_temp.queued(), 1, 'with one call');
select ok((select q.headers ->> 'x-internal-auth' ~ '^v1:[0-9]+:[0-9a-f]{64}$' and not q.headers::text like '%ssss%'
    and convert_from(q.body, 'utf8') = '{}' from net.http_request_queue as q where q.url like '%/fuel-price-fetch'),
  'signed, with an empty body, and never the secret');

-- 04: 07:00 to 22:00 in Beirut, winter (UTC+2) and summer (UTC+3).
select is(pg_temp.run('2027-01-06 06:59'), '0 0 ok', 'before 07:00 in Beirut it does nothing');
select is(pg_temp.run('2027-01-06 07:00'), '1 1 ok', 'at 07:00 it wakes');
select is(pg_temp.run('2027-01-06 22:00'), '1 1 ok', 'at 22:00 too, the last of the day');
select is(pg_temp.run('2027-01-06 23:00'), '0 0 ok', 'at 23:00 not');
select is(private.job_fuel_price_fetch('2027-07-06 04:00+00'), 1, 'in summer 07:00 is 04:00 UTC');
select is(private.job_fuel_price_fetch('2027-01-06 04:00+00'), 0, 'in winter 04:00 UTC is 06:00');
select is(pg_temp.queued(), 4, 'only the runs of the day called');

-- A wake that cannot be queued is an error, never a quiet success.
delete from vault.secrets where name = 'internal_functions_secret';
select is(pg_temp.run('2027-01-06 12:00'), '0 0 wake: not_configured', 'without the secret the run is a failed one');
select is(pg_temp.run('2027-01-06 23:00'), '0 0 ok', 'but not at night, when nothing was to be sent');
select throws_ok($$select private.call_function('fuel-price')$$, 'PT400', 'invalid_input',
  'only the names of the catalogue can be woken');

select * from finish();
rollback;
