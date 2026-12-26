-- B15 (design 02 §14.4; 04 §3.3.6): the public places (the pin picker's common spots and the pin hint) as a
-- migration, so every deployed host has them. Until now only the demo seed loaded them, which never runs in
-- production. Town centres, neighbourhoods, squares and exits only: never a home and never a campus gate.
-- Idempotent and never an overwrite: a host that already has a place of the same id or name (staging, after a demo
-- reset) keeps its row. Generated from tools/seed (placesSql; four town points are the OpenStreetMap nodes, not the demo's); tools/checks/place-seed.test.ts holds the rows.
-- Map data (c) OpenStreetMap contributors, ODbL 1.0.
insert into public.places (id, name, kind, location, locality, district)
select v.id, v.name, v.kind, v.location, v.locality, v.district
from (values
  ('dad22ca9-82e4-4e72-821c-804fa4e9c8cd'::uuid, 'Kaslik exit', 'highway_exit'::public.place_kind, 'SRID=4326;POINT(35.6267 33.9817)'::geography, 'Kaslik', 'Kesrouan'),
  ('5fb3ee53-920b-4568-8f7e-36502eb68621'::uuid, 'Ghazir', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.662 34.017)'::geography, 'Ghazir', 'Kesrouan'),
  ('e542c6b7-5100-46a7-840a-610bb872f36b'::uuid, 'Zouk Mosbeh', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6152 33.9559)'::geography, 'Zouk Mosbeh', 'Kesrouan'),
  ('50a7538d-8736-453c-85e9-a32e26f2be43'::uuid, 'Nahr el Kalb', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.5985 33.956)'::geography, 'Nahr el Kalb', 'Metn'),
  ('b7ac0571-e4de-43a4-8f74-90e7f9023f1f'::uuid, 'Dbayeh exit', 'highway_exit'::public.place_kind, 'SRID=4326;POINT(35.588 33.938)'::geography, 'Dbayeh', 'Metn'),
  ('b37420ae-bb16-407b-8671-aa0eb85644eb'::uuid, 'Antelias square', 'meeting_point'::public.place_kind, 'SRID=4326;POINT(35.585 33.915)'::geography, 'Antelias', 'Metn'),
  ('2ac83aa2-78cf-481a-881f-1d270fd33ab1'::uuid, 'Jal el Dib', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.58 33.908)'::geography, 'Jal el Dib', 'Metn'),
  ('5340740c-d8aa-42b5-86e0-2c2fddc38f8a'::uuid, 'Zalka', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.57 33.898)'::geography, 'Zalka', 'Metn'),
  ('c0c68c99-6954-4f9e-827b-da07875620a3'::uuid, 'Jdeideh', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.5704 33.8922)'::geography, 'Jdeideh', 'Metn'),
  ('d4ba4f26-a354-4730-895a-3b5c7ade88a7'::uuid, 'Dora', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.548 33.897)'::geography, 'Dora', 'Metn'),
  ('7962d2dc-6e53-4b6c-88b1-f280f33c4820'::uuid, 'Sassine, Achrafieh', 'meeting_point'::public.place_kind, 'SRID=4326;POINT(35.524 33.887)'::geography, 'Achrafieh', 'Beirut'),
  ('784141dd-f38c-421b-8130-5d89f40d3579'::uuid, 'Hazmieh', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.54 33.855)'::geography, 'Hazmieh', 'Baabda'),
  ('1babe373-a7df-4850-8bab-c35a365ec06f'::uuid, 'Furn el Chebbak', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.525 33.868)'::geography, 'Furn el Chebbak', 'Baabda'),
  ('f8e3fc0c-a200-4c1f-8298-748ba93603bb'::uuid, 'Mansourieh', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.5665 33.8575)'::geography, 'Mansourieh', 'Metn'),
  ('8cd32e5b-e3a0-456b-862d-3ffce569b1f8'::uuid, 'Beit Mery', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6033 33.8663)'::geography, 'Beit Mery', 'Metn'),
  ('bf1aa376-146c-402c-89c7-6298eb3fd733'::uuid, 'Broummana', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.628 33.883)'::geography, 'Broummana', 'Metn'),
  ('8a06b085-4544-4989-8e11-e87d363f4b1c'::uuid, 'Tripoli, Al Tal square', 'meeting_point'::public.place_kind, 'SRID=4326;POINT(35.834 34.4367)'::geography, 'Tripoli', 'Tripoli'),
  ('03b9b158-5396-4775-8a26-3466a3417f20'::uuid, 'Bahsas', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.8255 34.418)'::geography, 'Bahsas', 'Tripoli'),
  ('d76568b0-bcda-46af-887b-d9e15bb741a7'::uuid, 'Saida, Elia square', 'meeting_point'::public.place_kind, 'SRID=4326;POINT(35.376 33.561)'::geography, 'Saida', 'Saida'),
  ('5dcdd621-e7fc-4497-86b3-89b3ef29b16c'::uuid, 'Zahle, Boulevard', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.902 33.846)'::geography, 'Zahle', 'Zahle'),
  ('59b34068-fb9a-4b93-86c0-4e78d175756f'::uuid, 'Chtaura', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.855 33.819)'::geography, 'Chtaura', 'Zahle'),
  ('5b4327cb-c0c5-4fdb-863b-d3867f5d7dd7'::uuid, 'Jounieh centre', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6201 33.9742)'::geography, 'Jounieh', 'Kesrouan'),
  ('0c9b2326-f804-490c-8ba6-b72e4b2b3781'::uuid, 'Zouk Mikael', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6214 33.9701)'::geography, 'Zouk Mikael', 'Kesrouan'),
  ('a07064b6-6b07-4486-8399-45bb440d4019'::uuid, 'Sahel Alma', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6563 33.9941)'::geography, 'Sahel Alma', 'Kesrouan'),
  ('d9f54853-e02c-4420-8322-854a911bc45d'::uuid, 'Haret Sakhr', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6428 33.989)'::geography, 'Haret Sakhr', 'Kesrouan'),
  ('fcd138bd-9c02-4b28-8a53-ab0e189ede76'::uuid, 'Adma', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.654 34.0266)'::geography, 'Adma', 'Kesrouan'),
  ('78e4e3c8-776a-497a-8224-74c735146956'::uuid, 'Kfar Yassine', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6361 34.025)'::geography, 'Kfar Yassine', 'Kesrouan'),
  ('363b0676-8501-4493-8f8d-d52a06abd550'::uuid, 'Bzoummar', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6804 33.9866)'::geography, 'Bzoummar', 'Kesrouan'),
  ('e0599cb5-fd17-4ca0-87f1-4aa5ba30ebeb'::uuid, 'Bsalim', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6045 33.8993)'::geography, 'Bsalim', 'Metn'),
  ('f83d888c-e84a-43d6-8206-8c336bb67095'::uuid, 'Fanar', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.5748 33.8804)'::geography, 'Fanar', 'Metn'),
  ('e04b2f8a-bf32-475e-895c-90ed154c27db'::uuid, 'Rabieh', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6056 33.9191)'::geography, 'Rabieh', 'Metn'),
  ('89cb3fe8-f79b-4b6b-8164-2bb34c283154'::uuid, 'Sin el Fil', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.5377 33.8779)'::geography, 'Sin el Fil', 'Metn'),
  ('e6e501a8-16b2-456f-8e8b-5d31de0268ca'::uuid, 'Dekwaneh', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.5466 33.8804)'::geography, 'Dekwaneh', 'Metn'),
  ('0d55a354-ca28-4c23-8140-3345dd6ec286'::uuid, 'Mkalles', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.5564 33.8608)'::geography, 'Mkalles', 'Metn'),
  ('dbf75310-593e-45ac-828b-21c597696bb8'::uuid, 'Bikfaya', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6844 33.9222)'::geography, 'Bikfaya', 'Metn'),
  ('b697120f-6969-4db5-8692-926c3aa51b89'::uuid, 'Baabdat', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6675 33.8873)'::geography, 'Baabdat', 'Metn'),
  ('6bb39e18-a99e-4f0d-84ef-b28947d2e79a'::uuid, 'Ajaltoun', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6856 33.9651)'::geography, 'Ajaltoun', 'Kesrouan'),
  ('f9459d70-a72a-4aff-85ca-7eea5ed6debd'::uuid, 'Mar Mikhael', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.5252 33.8969)'::geography, 'Mar Mikhael', 'Beirut'),
  ('3e749d75-b6c0-4b7d-85a7-0702a812074a'::uuid, 'Badaro', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.516 33.8758)'::geography, 'Badaro', 'Beirut'),
  ('0f6b00eb-3ab3-49a9-855b-01fb483ed4be'::uuid, 'Gemmayzeh', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.5097 33.897)'::geography, 'Gemmayzeh', 'Beirut'),
  ('3f804955-8d75-454b-8eb1-c0416ce88bca'::uuid, 'Hamra', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.482 33.8955)'::geography, 'Hamra', 'Beirut'),
  ('215009c6-1217-464f-8145-33a15c73a71c'::uuid, 'Baabda centre', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.5446 33.8335)'::geography, 'Baabda', 'Baabda'),
  ('4a08b61e-181c-46e1-8b51-2a9e2c9dc001'::uuid, 'Hadath', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.5363 33.835)'::geography, 'Hadath', 'Baabda'),
  ('0c1e8651-44ac-4ece-866d-aa16dc27ff59'::uuid, 'Ras el Matn', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.6616 33.8489)'::geography, 'Ras el Matn', 'Baabda'),
  ('2b98a572-eea7-40e8-8cda-270f98886126'::uuid, 'Mina', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.8146 34.4511)'::geography, 'Mina', 'Tripoli'),
  ('20f2cd50-ccca-42ac-81e1-cbb02c9944a3'::uuid, 'Amioun', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.8167 34.3001)'::geography, 'Amioun', 'Koura'),
  ('0f035fef-074b-4a99-80ae-af686fb580bc'::uuid, 'Kousba', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.8503 34.2984)'::geography, 'Kousba', 'Koura'),
  ('40f1fc93-9080-4f52-8b29-8c33beb422c8'::uuid, 'Kfar Hata', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.7486 34.2834)'::geography, 'Kfar Hata', 'Koura'),
  ('ae75b383-241b-4833-88f0-9f2b3f8767b5'::uuid, 'Bramiyeh', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.3922 33.574)'::geography, 'Bramiyeh', 'Saida'),
  ('7d017077-6d17-40fe-8d2c-806acb95e660'::uuid, 'Haret Saida', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.3956 33.5563)'::geography, 'Haret Saida', 'Saida'),
  ('fe66784f-0b19-4c7e-855a-eb2f8e3405a1'::uuid, 'Ksara', 'landmark'::public.place_kind, 'SRID=4326;POINT(35.8955 33.828)'::geography, 'Ksara', 'Zahle')
) as v (id, name, kind, location, locality, district)
where not exists (select 1 from public.places p where p.id = v.id or p.name = v.name)
on conflict (id) do nothing;
