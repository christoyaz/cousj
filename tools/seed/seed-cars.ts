// The demo driver's car (02 §14.3; demo script §8.2 (4)): Karim's grey Kia Picanto 1.2 AT 2026, his default, with a
// sentinel plate (6.9 L/100 km). The year is the car list's: the app refuses to save a year outside the model's, and
// DS-X1-1 saves this car. The app's screens show it only while features.vehicles is on. Fictitious data.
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
  select ${lit(CAR)}, ${lit(karim.sub)}, m.id, 2026, 'grey', 'X123', true
  from public.vehicle_models as m where m.slug = ${lit(MODEL)};
  if not found then
    raise exception 'demo seed: the car list has no model for the demo driver';
  end if;
end
$car$;
`;
}
