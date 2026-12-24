-- B29 (design 02 §6.3.2, 03 §3.2, §3.8): an occurrence of a weekly series keeps its date. The materialisation job
-- and the series calls find a date's trip by trips.occurrence_date, which update_trip sets from the new departure,
-- so an occurrence moved to another date would be made a second time by the next run, and one moved onto a date the
-- series already holds would break trips_series_date_key. A new time on the same date is untouched; a one-off trip,
-- or one whose series is gone, can still change date.
create function private.keep_series_date() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception using errcode = 'PT400', message = 'invalid_input',
    detail = pg_catalog.json_build_object('field', 'departure_at', 'rule', 'series_date')::text,
    hint = 'errors.invalid_input';
end;
$$;
revoke all on function private.keep_series_date() from public, anon, authenticated;
comment on function private.keep_series_date() is
  'B29: trigger, refuses moving a weekly series occurrence to another date.';

create trigger trips_keep_series_date
  before update of occurrence_date on public.trips
  for each row
  when (old.series_id is not null and new.series_id = old.series_id
    and new.occurrence_date is distinct from old.occurrence_date)
  execute function private.keep_series_date();
