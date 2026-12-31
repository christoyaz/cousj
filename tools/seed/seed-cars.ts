// The demo driver's car (02 §14.3; demo script §8.2 (4)): Karim's grey Kia Picanto 1.2 AT 2021, his default, with a
// sentinel plate. The car list holds the Picanto from 2026 only, and the script's year is kept: the figures are the
// 2026 entry's (6.9 L/100 km, the script's own). The car shows only while features.vehicles is on. Fictitious data.
import { lit, type DemoPlan } from './seed.ts';

const CAR = 'd0000000-0000-4000-8000-000000000c01';
const MODEL = 'ademe-kia-picanto-ice-1.2-at-2026';

export function carsSql(plan: DemoPlan): string {
  const karim = plan.members.find((m) => m.username === 'karim.haddad');
  if (karim === undefined) throw new Error('seed: no karim.haddad for the demo car');
  return `-- The demo driver's car (demo script §8.2 (4)).
do $car$
begin
  insert into public.vehicles (id, owner_id, vehicle_model_id, model_year, colour, plate, is_default)
  select ${lit(CAR)}, ${lit(karim.sub)}, m.id, 2021, 'grey', 'X123', true
  from public.vehicle_models as m where m.slug = ${lit(MODEL)};
  if not found then
    raise exception 'demo seed: the car list has no model for the demo driver';
  end if;
end
$car$;
`;
}
