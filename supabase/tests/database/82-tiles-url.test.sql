-- B45: map.tiles_url takes the self-hosted archive's form (04 §4.1: pmtiles://https://…), which the runbook,
-- tools/tiles/build.ts and deploy.sh give, and plain https. Glyphs and sprites stay https only. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);
set local search_path = "$user", public, extensions;

select lives_ok($$ select private.check_setting_rules('map.tiles_url', '"pmtiles://https://tiles.example.test/lebanon-20261214.pmtiles"') $$,
  'the self-hosted archive address is accepted');
-- The other three values the map jobs give for a self-hosted archive.
select lives_ok($$ select private.check_setting_rules('map.tiles_source', '"self"') $$, 'the self-hosted source is accepted');
select lives_ok($$ select private.check_setting_rules('map.glyphs_url', '"https://tiles.example.test/fonts"') $$,
  'the glyphs address is accepted');
select lives_ok($$ select private.check_setting_rules('map.sprite_url', '"https://tiles.example.test/sprites/ofm_f384/ofm"') $$,
  'the sprite address is accepted');
select lives_ok($$ select private.check_setting_rules('map.tiles_url', '"pmtiles://https://tiles.example.test:443/a.pmtiles"') $$,
  'a port is accepted');
select lives_ok($$ select private.check_setting_rules('map.tiles_url', '"https://tiles.example.test/style"') $$,
  'https stays accepted');
select lives_ok($$ select private.check_setting_rules('map.tiles_url', '""') $$, 'empty stays accepted');

select throws_ok(format($$ select private.check_setting_rules(%L, %L::jsonb) $$, k, to_jsonb(v)::text), 'PT400',
  'invalid_input', k || ' refuses ' || v)
from (values
  ('map.tiles_url', 'pmtiles://http://tiles.example.test/a.pmtiles'),
  ('map.tiles_url', 'pmtiles://file:///sdcard/a.pmtiles'),
  ('map.tiles_url', 'pmtiles://https://'),
  ('map.tiles_url', 'pmtiles://https://tiles.example.test'),
  ('map.tiles_url', 'pmtiles://https://tiles.example.test/fonts'),
  ('map.tiles_url', 'pmtiles://https://tiles.example.test/.pmtiles'),
  ('map.tiles_url', 'pmtiles://https:///a.pmtiles'),
  ('map.tiles_url', 'pmtiles://https://user:word@tiles.example.test/a.pmtiles'),
  ('map.tiles_url', 'pmtiles://https://tiles.example.test/a.pmtiles?key=1'),
  ('map.tiles_url', 'pmtiles://https://tiles.example.test/a#b.pmtiles'),
  ('map.tiles_url', E'pmtiles://https://tiles.example.test/a.pmtiles\n'),
  ('map.tiles_url', 'pmtiles://pmtiles://https://tiles.example.test/a.pmtiles'),
  ('map.glyphs_url', 'pmtiles://https://tiles.example.test/{fontstack}/{range}.pbf'),
  ('map.sprite_url', 'pmtiles://https://tiles.example.test/sprite')
) as t (k, v);

select * from finish();
rollback;
