-- B15: four towns were seeded at approximate points 1.1 to 1.7 km from the places they name. 20261225350500 gives a
-- new host the OpenStreetMap place node; a host that already held them (staging, after a demo reset) kept the old
-- point. This moves those rows, and only while they are still within 1 m of the old point, so a point edited in the
-- console stays. Map data (c) OpenStreetMap contributors, ODbL 1.0.
update public.places as p
set location = v.new_location
from (values
  ('e542c6b7-5100-46a7-840a-610bb872f36b'::uuid, 'SRID=4326;POINT(35.6125 33.968)'::extensions.geography, 'SRID=4326;POINT(35.6152 33.9559)'::extensions.geography),
  ('c0c68c99-6954-4f9e-827b-da07875620a3'::uuid, 'SRID=4326;POINT(35.56 33.88)'::extensions.geography, 'SRID=4326;POINT(35.5704 33.8922)'::extensions.geography),
  ('f8e3fc0c-a200-4c1f-8298-748ba93603bb'::uuid, 'SRID=4326;POINT(35.578 33.862)'::extensions.geography, 'SRID=4326;POINT(35.5665 33.8575)'::extensions.geography),
  ('8cd32e5b-e3a0-456b-862d-3ffce569b1f8'::uuid, 'SRID=4326;POINT(35.598 33.857)'::extensions.geography, 'SRID=4326;POINT(35.6033 33.8663)'::extensions.geography)
) as v (id, old_location, new_location)
where p.id = v.id and extensions.st_dwithin(p.location, v.old_location, 1);
