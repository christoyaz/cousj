// X5's reads (05 M50; 03 §4.7 get_trip_share_card; 02 §6.11.8): the features.urgence flag with the
// urgence.numbers rows of app_settings, and the share card's answer. Parsed before use; a broken number list
// keeps the flag and leaves the app's compiled-in numbers in place.
import { z } from 'zod';
import { tripVehicle, type TripVehicle } from './vehicles.ts';

export interface EmergencyNumber {
  number: string;
  label: string;
}

export interface EmergencySettings {
  enabled: boolean;
  /** Null when the server's list is not usable. */
  numbers: EmergencyNumber[] | null;
}

const numbers = z
  .array(z.object({ number: z.string().regex(/^[0-9]{3,8}$/), label: z.string().min(1).max(40) }))
  .min(1)
  .max(8);

const rows = z.array(z.object({ key: z.string(), value: z.unknown() }));

export function parseEmergencySettings(answer: unknown): EmergencySettings | null {
  const parsed = rows.safeParse(answer);
  if (!parsed.success) return null;
  const value = (key: string) => parsed.data.find((row) => row.key === key)?.value;
  const enabled = value('features.urgence');
  if (typeof enabled !== 'boolean') return null;
  const list = numbers.safeParse(value('urgence.numbers'));
  return { enabled, numbers: list.success ? list.data : null };
}

const saved = z.object({ enabled: z.boolean(), numbers: numbers.nullable() });

/** The copy kept on the phone, read back: null for anything else, as another version of the app might leave. */
export function parseSavedEmergency(copy: unknown): EmergencySettings | null {
  const parsed = saved.safeParse(copy);
  return parsed.success ? parsed.data : null;
}

const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

const shared = {
  ref: z.string(),
  direction: z.enum(['to_campus', 'from_campus']),
  campus_short_name: z.string(),
  area_label: z.string(),
  departure_at: instant,
  latest_arrival_at: instant.nullable(),
  car: tripVehicle.default(null),
};

const card = z.discriminatedUnion('relation', [
  z.object({ ...shared, relation: z.literal('driver'), passenger_names: z.array(z.string()) }),
  z.object({
    ...shared,
    relation: z.literal('passenger'),
    driver_name: z.string().nullable(),
    pickup_label: z.string(),
    dropoff_label: z.string().nullable(),
    pickup_at: instant,
  }),
]);

interface CardBase {
  ref: string;
  direction: 'to_campus' | 'from_campus';
  campusShortName: string;
  areaLabel: string;
  departureAt: Date;
  latestArrivalAt: Date | null;
  /** X1: the trip's car; the plate when this member may read it. */
  car: TripVehicle | null;
}

export type ShareCard = CardBase &
  (
    | { relation: 'driver'; passengerNames: string[] }
    | {
        relation: 'passenger';
        driverName: string | null;
        pickupLabel: string;
        dropoffLabel: string | null;
        pickupAt: Date;
      }
  );

export function parseShareCard(answer: unknown): ShareCard | null {
  const parsed = card.safeParse(answer);
  if (!parsed.success) return null;
  const c = parsed.data;
  const base: CardBase = {
    ref: c.ref,
    direction: c.direction,
    campusShortName: c.campus_short_name,
    areaLabel: c.area_label,
    departureAt: c.departure_at,
    latestArrivalAt: c.latest_arrival_at,
    car: c.car,
  };
  return c.relation === 'driver'
    ? { ...base, relation: 'driver', passengerNames: c.passenger_names }
    : {
        ...base,
        relation: 'passenger',
        driverName: c.driver_name,
        pickupLabel: c.pickup_label,
        dropoffLabel: c.dropoff_label,
        pickupAt: c.pickup_at,
      };
}
