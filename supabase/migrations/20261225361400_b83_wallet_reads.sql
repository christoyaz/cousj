-- B83 (design 02 §7.1; 03 §4.11; 05 M51, M54, M55): a member reads their own test wallet. Pretend money, demo members
-- only, and nothing while features.wallet is off. Read only: a demo member with no account yet is shown the $20.00
-- the first hold will give them (B82), and no account is opened by looking.

-- Whether the caller has a wallet to look at.
create function private.wallet_visible(p_uid uuid) returns boolean
language sql stable set search_path = ''
as $$
  select coalesce((private.setting('features.wallet') #>> '{}')::boolean, false)
    and exists (select 1 from public.profiles as p where p.id = p_uid and p.is_demo)
$$;
revoke all on function private.wallet_visible(uuid) from public, anon, authenticated, service_role;

create function public.get_wallet_summary() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_eligible boolean;
  v_available bigint := 0;
  v_held bigint := 0;
begin
  perform private.assert_not_deleted(v_uid);
  v_eligible := private.wallet_visible(v_uid);
  if v_eligible then
    select coalesce(sum(a.balance_minor) filter (where a.kind = 'user_available'), 0),
      coalesce(sum(a.balance_minor) filter (where a.kind = 'user_held'), 0)
    into v_available, v_held
    from wallet.wallet_accounts as a where a.owner_id = v_uid;
    if not exists (select 1 from wallet.wallet_accounts as a where a.owner_id = v_uid) then
      v_available := 2000;
    end if;
  end if;
  return jsonb_build_object(
    'eligible', v_eligible,
    'paid_rides', v_eligible and coalesce((private.setting('wallet.enabled') #>> '{}')::boolean, false),
    'available_minor', v_available, 'held_minor', v_held, 'currency', 'USD', 'test_mode', true);
end;
$$;

-- The caller's money set aside as a passenger, the soonest ride first.
create function public.list_wallet_holds() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  perform private.assert_not_deleted(v_uid);
  if not private.wallet_visible(v_uid) then
    return '[]'::jsonb;
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'booking_id', h.booking_id,
        'trip_id', b.trip_id,
        'departure_at', t.departure_at,
        'direction', t.direction,
        'campus_code', c.code,
        -- 02 DM-7, DM-8: the driver as private.person shows them (none across a block, or once they are restricted
        -- or leaving), and no name to a member who may not take part. The money stays the caller's.
        'driver_name', case when private.is_active_member(v_uid)
          then (select (p.who ->> 'first_name') || ' ' || (p.who ->> 'last_name')
            from (select private.person(v_uid, h.payee_id) as who) as p) end,
        'amount_minor', h.held_minor,
        'state', case when b.status = 'disputed' then 'disputed' else 'held' end
      ) order by t.departure_at, h.booking_id), '[]'::jsonb)
    from wallet.wallet_holds as h
    join public.bookings as b on b.id = h.booking_id
    join public.trips as t on t.id = b.trip_id
    join public.campuses as c on c.id = t.campus_id
    where h.payer_id = v_uid and h.status <> 'settled'
  );
end;
$$;

-- What changed the caller's money, newest first, 20 a page. One line a movement: setting money aside and giving it all
-- back change nothing the caller owns, so they are not lines. The cursor is the last line's id.
create function public.list_wallet_history(p_cursor bigint default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_items jsonb;
begin
  perform private.assert_not_deleted(v_uid);
  if not private.wallet_visible(v_uid) then
    return jsonb_build_object('items', '[]'::jsonb, 'next_cursor', null);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'at', x.created_at, 'kind', x.kind, 'amount_minor', x.amount, 'trip_id', b.trip_id
    ) order by x.id desc), '[]'::jsonb)
  into v_items
  from (
    select max(l.id) as id, j.id as journal_id, j.kind, j.created_at, j.ref_type, j.ref_id,
      sum(l.amount_minor)::bigint as amount
    from wallet.wallet_accounts as a
    join wallet.wallet_ledger as l on l.account_id = a.id
    join wallet.wallet_journals as j on j.id = l.journal_id
    where a.owner_id = v_uid
    group by j.id
    having sum(l.amount_minor) <> 0 and (p_cursor is null or max(l.id) < p_cursor)
    order by max(l.id) desc
    limit 21
  ) as x
  left join wallet.wallet_holds as h on x.ref_type = 'hold' and h.id = x.ref_id
  left join public.bookings as b on b.id = h.booking_id;
  if jsonb_array_length(v_items) <= 20 then
    return jsonb_build_object('items', v_items, 'next_cursor', null);
  end if;
  return jsonb_build_object('items', v_items - 20, 'next_cursor', v_items -> 19 -> 'id');
end;
$$;

revoke all on function public.get_wallet_summary() from public, anon, service_role;
revoke all on function public.list_wallet_holds() from public, anon, service_role;
revoke all on function public.list_wallet_history(bigint) from public, anon, service_role;
grant execute on function public.get_wallet_summary() to authenticated;
grant execute on function public.list_wallet_holds() to authenticated;
grant execute on function public.list_wallet_history(bigint) to authenticated;
comment on function public.get_wallet_summary() is
  'B83, 03 §4.11: the caller''s test wallet balance and held money. Pretend money.';
comment on function public.list_wallet_holds() is
  'B83, 03 §4.11: the caller''s own held seats. Pretend money.';
comment on function public.list_wallet_history(bigint) is
  'B83, 03 §4.11: the caller''s own wallet movements, newest first. Pretend money.';
