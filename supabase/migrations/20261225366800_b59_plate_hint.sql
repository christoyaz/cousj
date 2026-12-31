-- B59 (review-log X1-1: "•• " and the last two digits): the masked plate took the last two characters, so a plate of
-- one digit ('B1') showed whole. It takes digits only now. Forward-only.
-- replaces: private.plate_hint 20261018040000

create or replace function private.plate_hint(p text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select '•• ' || right(regexp_replace(p, '[^0-9]', '', 'g'), 2)
$$;

-- A stored generated column keeps its old value until it is computed again.
alter table public.vehicles alter column plate_hint set expression as (private.plate_hint(plate));
