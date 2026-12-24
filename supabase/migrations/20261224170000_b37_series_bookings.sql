-- B37 part 1 (design 02 §4, §5.3, §6.4.4, §6.4.5, §9; 03 §3.6 SB-1 to SB-4; 08 §6.3): the standing weekly booking's
-- table. A passenger's "every Monday" on a series is one row (a weekday of a series, renewed when each occurrence is
-- materialised, part 3); it is read through RLS by the passenger and the driver only and written by RPCs only (02 DM-1;
-- parts 2 to 4 bring them, so this part holds no function a client can call). Also here: the status edges (active ⇄
-- paused, either → ended), private.rls_series_member now answering "true" for a passenger with an active or paused
-- standing booking (so a standing passenger reads the series and its skipped dates, 02 §5.3), and bookings.series_booking_id,
-- the link from a seat to the standing booking that renewed it (set null). The columns are 02 §6.4.4's, none more.
-- Built on main's newest private.check_transition (20261222040000), copied whole with one addition.

create type public.series_booking_status as enum ('active', 'paused', 'ended');

create table public.series_bookings (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.trip_series (id) on delete cascade,
  passenger_id uuid references public.profiles (id) on delete set null,
  driver_id uuid references public.profiles (id) on delete set null,
  weekday smallint not null constraint series_bookings_weekday_chk check (weekday between 1 and 7),
  pickup_point extensions.geography(point, 4326),
  pickup_label text not null constraint series_bookings_pickup_label_chk check (private.is_clean_text(pickup_label, 120)),
  pickup_offset_s integer not null,
  status public.series_booking_status not null default 'active',
  ended_reason text constraint series_bookings_ended_reason_chk check (private.is_clean_text(ended_reason, 120)),
  consecutive_unfunded smallint not null default 0 constraint series_bookings_unfunded_chk check (consecutive_unfunded >= 0),
  created_from_request_id uuid references public.ride_requests (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint series_bookings_passenger_chk check (passenger_id is not null or status = 'ended'),
  constraint series_bookings_ended_at_chk check ((status = 'ended') = (ended_at is not null))
);
-- 02 §6.4.4: one live standing seat per passenger, series and weekday; the renewal's lookup; the passenger's own list.
create unique index series_bookings_live_key on public.series_bookings (series_id, passenger_id, weekday)
  where status in ('active', 'paused');
create index series_bookings_renewal_idx on public.series_bookings (series_id, weekday) where status = 'active';
create index series_bookings_passenger_idx on public.series_bookings (passenger_id, status);
alter table public.series_bookings enable row level security;
-- 03 §3.18, SB-4 (B37 part 1b): a deleted passenger's seat rows are deleted with their profile, before the foreign keys act. Set null
-- alone left each row readable to the driver after the passenger had blocked them, since the block row goes with its blocker and
-- the policy lets a row with no passenger through (08 §6.3: the pickup place is the passenger's); a cascade would instead set a
-- booking's series_booking_id and passenger_id in one statement, which the foreign keys cannot both apply to the same row. A deleted
-- driver's seats end with their series (deletion_effects) and go with it (trip_series.driver_id cascades).
create function private.delete_member_seats() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from public.series_bookings as sb where sb.passenger_id = old.id;
  return old;
end;
$$;
revoke all on function private.delete_member_seats() from public, anon, authenticated, service_role;
create trigger profiles_delete_member_seats before delete on public.profiles
  for each row execute function private.delete_member_seats();

-- 03 §3.18 (B43): a member scheduled for deletion starts no new standing seat, as no other table that holds a member
-- (private.refuse_scheduled_deletion, 20261222410000): no function that inserts here, now or later, can forget it.
create trigger series_bookings_refuse_scheduled_deletion before insert on public.series_bookings
  for each row execute function private.refuse_scheduled_deletion('passenger_id', 'driver_id');

-- 02 §9: the standing booking's edges added to the whole table so far (each step's migration replaces it).
create or replace function private.check_transition(p_table text, p_from text, p_to text) returns void
language plpgsql set search_path = ''
as $$
declare
  v_edges constant jsonb := '{
    "trips": {
      "scheduled": ["boarding", "in_progress", "lapsed", "cancelled"],
      "boarding": ["in_progress", "lapsed", "cancelled"],
      "in_progress": ["arrived", "cancelled"],
      "arrived": ["completed"]
    },
    "trip_stops": {
      "pending": ["done", "removed"]
    },
    "ride_requests": {
      "pending": ["accepted", "declined", "withdrawn", "expired", "cancelled"]
    },
    "bookings": {
      "confirmed": ["boarded", "completed", "no_show", "driver_no_show", "disputed", "cancelled_by_passenger",
        "cancelled_by_driver", "cancelled_by_system"],
      "boarded": ["completed", "disputed", "cancelled_by_driver", "cancelled_by_system"],
      "no_show": ["disputed"],
      "driver_no_show": ["disputed"],
      "completed": ["disputed"],
      "disputed": ["completed", "no_show", "driver_no_show", "cancelled_by_system"]
    },
    "reports": {
      "open": ["in_review", "dismissed"],
      "in_review": ["open", "actioned", "dismissed", "escalated"],
      "escalated": ["actioned", "dismissed"],
      "actioned": ["in_review"],
      "dismissed": ["in_review"]
    },
    "trip_series": {
      "active": ["paused", "ended"],
      "paused": ["active", "ended"]
    },
    "series_bookings": {
      "active": ["paused", "ended"],
      "paused": ["active", "ended"]
    },
    "data_exports": {
      "requested": ["building", "failed"],
      "building": ["ready", "failed"],
      "ready": ["expired"]
    }
  }'::jsonb;
  v_allowed text[];
begin
  if p_from is not distinct from p_to then
    return;
  end if;
  v_allowed := array(select jsonb_array_elements_text(coalesce(v_edges -> p_table -> p_from, '[]')));
  if p_to is null or not (p_to = any (v_allowed)) then
    raise exception using
      errcode = 'PT409',
      message = 'invalid_state',
      detail = json_build_object('table', p_table, 'state', p_from, 'to', p_to, 'allowed', v_allowed)::text,
      hint = 'errors.invalid_state';
  end if;
end;
$$;

create trigger series_bookings_status before update of status on public.series_bookings
  for each row execute function private.status_transition();
create trigger series_bookings_touch before update on public.series_bookings
  for each row execute function private.touch_updated_at();

-- 02 §6.4.4: SELECT for the passenger and the driver, no write policy, no anon, every column granted. Review round 2
-- (DM-7, as bookings_select and ride_requests_select were amended): unless a block separates the two, either way, so a
-- block hides the standing seat and its pickup place from the one who was blocked and from the one who blocked.
create policy series_bookings_select on public.series_bookings for select to authenticated using (
  (passenger_id = (select auth.uid())
    and (driver_id is null or not (driver_id = any ((select private.rls_block_set())::uuid[]))))
  or (driver_id = (select auth.uid())
    and (passenger_id is null or not (passenger_id = any ((select private.rls_block_set())::uuid[])))));
grant select on public.series_bookings to authenticated;

-- 02 §5.3: the series link, answered about the caller only: the driver, or a passenger with an active or paused
-- standing booking on it (the B29 version knew the driver alone). The passenger's branch is a social branch, so it
-- keeps DM-7 and DM-8 as rls_trip_participant does: the caller is an active member and no block separates them
-- from the series' driver (review round 1: a blocked or suspended member kept reading the series and its pin).
-- Same signature, so the policies keep it.
create or replace function private.rls_series_member(p_series uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.trip_series as s where s.id = p_series and s.driver_id = (select auth.uid()))
    or (private.is_active_member((select auth.uid()))
      and exists (select 1 from public.series_bookings as b
        join public.trip_series as s on s.id = b.series_id
        where b.series_id = p_series and b.passenger_id = (select auth.uid()) and b.status in ('active', 'paused')
          and not private.is_blocked_between(s.driver_id, (select auth.uid()))))
$$;
revoke all on function private.rls_series_member(uuid) from public, anon, service_role;
grant execute on function private.rls_series_member(uuid) to authenticated;

-- 02 §6.4.5: the seat's link to the standing booking that renewed it; the cancel and renewal paths look a seat up by it.
alter table public.bookings add column series_booking_id uuid references public.series_bookings (id) on delete set null;
create index bookings_series_booking_idx on public.bookings (series_booking_id);
