// B57's car answers (03 §4 Cars; review-log X1-1 to X1-7), as 20261225348600_b57_car_rpcs.sql and 20261225349000_b57_car_delete_and_trip_car.sql build them. A
// malformed answer is null; parsed rows keep only the keys the screens use (the consumption figures are X3's).
import { z } from 'zod';

export const VEHICLE_COLOURS = [
  'white',
  'black',
  'silver',
  'grey',
  'blue',
  'red',
  'green',
  'beige',
  'brown',
  'yellow',
  'orange',
  'other',
] as const;
export type VehicleColour = (typeof VEHICLE_COLOURS)[number];

/** 04 §7.6's eight, which "My model isn't listed" offers (review-log X1-5). */
export const VEHICLE_CATEGORIES = [
  'small_city',
  'compact',
  'family_sedan',
  'compact_suv',
  'pickup',
  'large_suv',
  'hybrid',
  'electric',
] as const;
export type VehicleCategory = (typeof VEHICLE_CATEGORIES)[number];

/** X1-1: one letter and up to six digits, as the server stores it. */
export const VEHICLE_PLATE = /^[A-Z][0-9]{1,6}$/;

const text = z.string().min(1);

const vehicle = z.object({
  id: z.uuid(),
  vehicle_model_id: z.int().positive(),
  make: text,
  model: text,
  variant: text.nullable(),
  category: z.enum(VEHICLE_CATEGORIES),
  model_year: z.int(),
  colour: z.enum(VEHICLE_COLOURS),
  plate: z.string().regex(VEHICLE_PLATE),
  is_default: z.boolean(),
});

/** One of the caller's own cars, with the full plate (only its owner reads this shape). */
export interface Vehicle {
  id: string;
  vehicleModelId: number;
  make: string;
  model: string;
  variant: string | null;
  category: VehicleCategory;
  modelYear: number;
  colour: VehicleColour;
  plate: string;
  isDefault: boolean;
}

function toVehicle(row: z.infer<typeof vehicle>): Vehicle {
  return {
    id: row.id,
    vehicleModelId: row.vehicle_model_id,
    make: row.make,
    model: row.model,
    variant: row.variant,
    category: row.category,
    modelYear: row.model_year,
    colour: row.colour,
    plate: row.plate,
    isDefault: row.is_default,
  };
}

export function parseMyVehicles(answer: unknown): Vehicle[] | null {
  const parsed = z.array(vehicle).safeParse(answer);
  return parsed.success ? parsed.data.map(toVehicle) : null;
}

export function parseSavedVehicle(answer: unknown): Vehicle | null {
  const parsed = vehicle.safeParse(answer);
  return parsed.success ? toVehicle(parsed.data) : null;
}

export function parseVehicleDeleted(answer: unknown): { id: string } | null {
  const parsed = z.object({ id: z.uuid() }).safeParse(answer);
  return parsed.success ? { id: parsed.data.id } : null;
}

const models = z.array(
  z
    .object({
      id: z.int().positive(),
      make: text,
      model: text,
      variant: text.nullable(),
      model_year_from: z.int(),
      model_year_to: z.int(),
    })
    .refine((m) => m.model_year_from <= m.model_year_to),
);

/** A model the picker offers. */
export interface VehicleModelOption {
  id: number;
  make: string;
  model: string;
  variant: string | null;
  yearFrom: number;
  yearTo: number;
}

export function parseVehicleModels(answer: unknown): VehicleModelOption[] | null {
  const parsed = models.safeParse(answer);
  if (!parsed.success) return null;
  return parsed.data.map((m) => ({
    id: m.id,
    make: m.make,
    model: m.model,
    variant: m.variant,
    yearFrom: m.model_year_from,
    yearTo: m.model_year_to,
  }));
}

export const tripVehicle = z
  .object({
    make: text,
    model: text,
    category: z.enum(VEHICLE_CATEGORIES),
    colour: z.enum(VEHICLE_COLOURS),
    plate: z.string().regex(VEHICLE_PLATE).nullable(),
  })
  .nullable();

/** A trip's car as its people see it (X1-2): the plate only to those the server gives it to. */
export interface TripVehicle {
  make: string;
  model: string;
  category: VehicleCategory;
  colour: VehicleColour;
  plate: string | null;
}

/** `{ car: null }` for a trip with no car; null for a malformed answer. */
export function parseTripVehicle(answer: unknown): { car: TripVehicle | null } | null {
  const parsed = tripVehicle.safeParse(answer);
  return parsed.success ? { car: parsed.data } : null;
}
