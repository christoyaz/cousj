-- B94 (review-log X7-5): a town or village name, seeded from our OpenStreetMap extract for place-name search. An enum
-- value is added in its own file: nothing may use it in the transaction that adds it.
alter type public.place_kind add value 'locality';
