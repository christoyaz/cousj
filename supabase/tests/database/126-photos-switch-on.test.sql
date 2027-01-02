-- B58: the photo screens are on main, so an admin may turn features.photos on; it stays off until then.
begin;
select plan(2);
select is((select s.editable from public.app_settings as s where s.key = 'features.photos'), true,
  'features.photos can be changed from the console');
select is((select s.value from public.app_settings as s where s.key = 'features.photos'), 'false'::jsonb,
  'and it is still off');
select * from finish();
rollback;
