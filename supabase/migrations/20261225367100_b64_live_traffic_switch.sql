-- B64: the See live traffic button (05 M36) gets its own switch, features.live_traffic, seeded off. The button only
-- opens Google Maps' traffic layer on the trip's campus; nothing on the server reads the flag. It is editable from
-- the console at once, because the app part lands with it. Turning it on waits for the privacy notice's words and
-- the student's yes. Forward-only.
insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
values ('features.live_traffic', 'false', '{"type":"boolean"}', 'member', true, 'features', 'X2',
  'settings.features.live_traffic.help');
