-- B45: map.tiles_url takes the self-hosted archive's form (04 §4.1: pmtiles://https://…), which the runbook,
-- tools/tiles/build.ts and deploy.sh give, and plain https. Glyphs and sprites stay https only. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);
set local search_path = "$user", public, extensions;

select lives_ok($$ select private.check_setting_rules('map.tiles_url', '"pmtiles://https://tiles.example.test/lebanon-20261214.pmtiles"') $$,
  'the self-hosted archive address is accepted');
select lives_ok($$ select private.check_setting_rules('map.tiles_url', '"https://tiles.example.test/style"') $$,
  'https stays accepted');
select lives_ok($$ select private.check_setting_rules('map.tiles_url', '""') $$, 'empty stays accepted');

select throws_ok(format($$ select private.check_setting_rules(%L, %L::jsonb) $$, k, to_jsonb(v)::text), 'PT400',
  'invalid_input', k || ' refuses ' || v)
from (values
  ('map.tiles_url', 'pmtiles://http://tiles.example.test/a.pmtiles'),
  ('map.tiles_url', 'pmtiles://file:///sdcard/a.pmtiles'),
  ('map.tiles_url', 'pmtiles://https://'),
  ('map.tiles_url', 'pmtiles://pmtiles://https://tiles.example.test/a.pmtiles'),
  ('map.glyphs_url', 'pmtiles://https://tiles.example.test/{fontstack}/{range}.pbf'),
  ('map.sprite_url', 'pmtiles://https://tiles.example.test/sprite')
) as t (k, v);

select * from finish();
rollback;
