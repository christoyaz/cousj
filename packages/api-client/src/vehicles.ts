// B57's typed car calls (03 §4 Cars; 05 M26, M46, M47; 09 §2.6): searchVehicleModels, listMyVehicles,
// upsertVehicle, deleteVehicle and getTripVehicle. Each is one call under the caller's abort signal, parsed with @cousj/schemas and settled as the
// first run's reads are. A key (`clientRequestId`) is the caller's: one per tap of Save. With the extra off every
// call answers invalid_input (vehicles, not_available). No plate, text or id is logged.
import {
  parseMyVehicles,
  parseSavedVehicle,
  parseTripVehicle,
  parseVehicleDeleted,
  parseVehicleModels,
  type TripVehicle,
  type Vehicle,
  type VehicleCategory,
  type VehicleColour,
  type VehicleModelOption,
} from '@cousj/schemas';
import type { Database } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

type Functions = Database['public']['Functions'];

/** The part of a client getTripVehicle uses. */
export interface TripVehicleClient {
  rpc(
    name: 'get_trip_vehicle',
    args: Functions['get_trip_vehicle']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client the four calls use; a SupabaseClient typed with the generated Database has it. */
export interface VehicleClient {
  rpc(
    name: 'search_vehicle_models',
    args: Functions['search_vehicle_models']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(name: 'list_my_vehicles'): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'upsert_vehicle',
    args: Functions['upsert_vehicle']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'delete_vehicle',
    args: Functions['delete_vehicle']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** At least 2 characters; at most 20 models answer. A year narrows them to the models sold that year. */
export async function searchVehicleModels(
  client: VehicleClient,
  input: { query: string; year: number | null },
  signal: AbortSignal,
): Promise<RpcResult<VehicleModelOption[]>> {
  const answer = await client
    .rpc('search_vehicle_models', {
      p_q: input.query,
      ...(input.year === null ? {} : { p_year: input.year }),
    })
    .abortSignal(signal);
  return settle(answer, signal, parseVehicleModels);
}

/** The caller's cars, the default first. */
export async function listMyVehicles(
  client: VehicleClient,
  signal: AbortSignal,
): Promise<RpcResult<Vehicle[]>> {
  return settle(await client.rpc('list_my_vehicles').abortSignal(signal), signal, parseMyVehicles);
}

/** What M47's Save sends: a model of the list or one of the eight categories, never both. */
export interface UpsertVehicleInput {
  /** Null for a new car. */
  id: string | null;
  modelId: number | null;
  fallbackCategory: VehicleCategory | null;
  modelYear: number;
  colour: VehicleColour;
  plate: string;
  isDefault: boolean;
  clientRequestId: string;
}

export async function upsertVehicle(
  client: VehicleClient,
  input: UpsertVehicleInput,
  signal: AbortSignal,
): Promise<RpcResult<Vehicle>> {
  const answer = await client
    .rpc('upsert_vehicle', {
      ...(input.id === null ? {} : { p_id: input.id }),
      ...(input.modelId === null ? {} : { p_vehicle_model_id: input.modelId }),
      ...(input.fallbackCategory === null ? {} : { p_fallback_category: input.fallbackCategory }),
      p_model_year: input.modelYear,
      p_colour: input.colour,
      p_plate: input.plate,
      p_is_default: input.isDefault,
      p_client_request_id: input.clientRequestId,
    })
    .abortSignal(signal);
  return settle(answer, signal, (data) => {
    const car = parseSavedVehicle(data);
    return car !== null && (input.id === null || car.id === input.id) ? car : null;
  });
}

/** Archives one of the caller's cars; vehicle_in_use while a ride that is not over, or a series, uses it. */
export async function deleteVehicle(
  client: VehicleClient,
  id: string,
  signal: AbortSignal,
): Promise<RpcResult<{ id: string }>> {
  const answer = await client.rpc('delete_vehicle', { p_id: id }).abortSignal(signal);
  return settle(answer, signal, (data) => {
    const deleted = parseVehicleDeleted(data);
    return deleted?.id === id ? deleted : null;
  });
}

/** A trip's car, for its driver and the members linked to it (X1-2). */
export async function getTripVehicle(
  client: TripVehicleClient,
  tripId: string,
  signal: AbortSignal,
): Promise<RpcResult<{ car: TripVehicle | null }>> {
  const answer = await client.rpc('get_trip_vehicle', { p_trip_id: tripId }).abortSignal(signal);
  return settle(answer, signal, parseTripVehicle);
}
