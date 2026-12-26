// B57's typed car calls (03 §4 Cars; 05 M46, M47): searchVehicleModels, listMyVehicles, upsertVehicle and
// deleteVehicle. Each is one call under the caller's abort signal, parsed with @cousj/schemas. The plate, the
// text searched and the ids are never logged.
import { describe, expect, it } from 'vitest';
import {
  deleteVehicle,
  getTripVehicle,
  listMyVehicles,
  searchVehicleModels,
  upsertVehicle,
  type TripVehicleClient,
  type VehicleClient,
} from '../index.ts';

const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const OTHER = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const RETRY_ID = '4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a';
const MALFORMED = { code: 'unknown', params: {}, hint: null };
const row = {
  id: ID,
  vehicle_model_id: 12,
  make: 'Zephyrine',
  model: 'Moulin',
  variant: null,
  category: 'family_sedan',
  model_year: 2020,
  colour: 'grey',
  plate: 'X123',
  is_default: true,
};

function rpcClient(data: unknown, error: unknown = null, status = 200) {
  const sent: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: VehicleClient & TripVehicleClient = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        sent.push({ name, args, signal });
        return Promise.resolve({ data, error, status });
      },
    }),
  };
  return { client, sent };
}
const signal = new AbortController().signal;
const input = {
  id: null,
  modelId: 12,
  fallbackCategory: null,
  modelYear: 2020,
  colour: 'grey',
  plate: 'x 123',
  isDefault: false,
  clientRequestId: RETRY_ID,
} as const;

describe('searchVehicleModels', () => {
  it('sends the text and the year, or no year', async () => {
    const { client, sent } = rpcClient([]);
    await searchVehicleModels(client, { query: 'mou', year: 2020 }, signal);
    await searchVehicleModels(client, { query: 'mou', year: null }, signal);
    expect(sent).toEqual([
      { name: 'search_vehicle_models', args: { p_q: 'mou', p_year: 2020 }, signal },
      { name: 'search_vehicle_models', args: { p_q: 'mou' }, signal },
    ]);
  });

  it('reads what the search found', async () => {
    const found = {
      id: 12,
      make: 'Zephyrine',
      model: 'Moulin',
      variant: 'GT',
      category: 'compact',
      model_year_from: 2018,
      model_year_to: 2022,
    };
    const { client } = rpcClient([found]);
    const result = await searchVehicleModels(client, { query: 'mou', year: null }, signal);
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0]).toMatchObject({ id: 12, make: 'Zephyrine', variant: 'GT' });
  });
});

describe('listMyVehicles', () => {
  it('reads the caller’s cars', async () => {
    const { client, sent } = rpcClient([row]);
    const result = await listMyVehicles(client, signal);
    expect(sent).toEqual([{ name: 'list_my_vehicles', args: undefined, signal }]);
    expect(result.data).toHaveLength(1);
  });

  it('keeps the server’s refusal, which is how the app knows the extra is off', async () => {
    const { client } = rpcClient(
      null,
      {
        code: 'PT422',
        message: 'invalid_input',
        details: '{"field":"vehicles","rule":"not_available"}',
        hint: null,
      },
      422,
    );
    const result = await listMyVehicles(client, signal);
    expect(result.error).toMatchObject({
      code: 'invalid_input',
      params: { rule: 'not_available' },
    });
  });
});

describe('upsertVehicle', () => {
  it('sends a new car with its model, without an id or a category', async () => {
    const { client, sent } = rpcClient(row);
    await upsertVehicle(client, input, signal);
    expect(sent[0]).toEqual({
      signal,
      name: 'upsert_vehicle',
      args: {
        p_vehicle_model_id: 12,
        p_model_year: 2020,
        p_colour: 'grey',
        p_plate: 'x 123',
        p_is_default: false,
        p_client_request_id: RETRY_ID,
      },
    });
  });

  it('reads the saved car back, for a new car and for an edit of that car', async () => {
    const added = await upsertVehicle(rpcClient(row).client, input, signal);
    expect(added.data).toMatchObject({ id: ID, plate: 'X123' });
    const edited = await upsertVehicle(rpcClient(row).client, { ...input, id: ID }, signal);
    expect(edited.data).toMatchObject({ id: ID });
  });

  it('sends the colour and the default the member chose', async () => {
    const { client, sent } = rpcClient(row);
    await upsertVehicle(client, { ...input, colour: 'blue', isDefault: true }, signal);
    expect(sent[0]?.args).toMatchObject({ p_colour: 'blue', p_is_default: true });
  });

  it('sends an edit by category', async () => {
    const { client, sent } = rpcClient(row);
    await upsertVehicle(
      client,
      { ...input, id: ID, modelId: null, fallbackCategory: 'compact' },
      signal,
    );
    expect(sent[0]?.args).toMatchObject({ p_id: ID, p_fallback_category: 'compact' });
    expect(sent[0]?.args).not.toHaveProperty('p_vehicle_model_id');
  });

  it('takes an edit’s answer for another car as malformed', async () => {
    const { client } = rpcClient(row);
    const result = await upsertVehicle(client, { ...input, id: OTHER }, signal);
    expect(result).toEqual({ data: null, error: MALFORMED });
  });
});

describe('deleteVehicle', () => {
  it('sends the id and reads it back', async () => {
    const { client, sent } = rpcClient({ id: ID });
    const result = await deleteVehicle(client, ID, signal);
    expect(sent).toEqual([{ name: 'delete_vehicle', args: { p_id: ID }, signal }]);
    expect(result.data).toEqual({ id: ID });
  });

  it('takes another car’s id as malformed', async () => {
    const { client } = rpcClient({ id: OTHER });
    expect(await deleteVehicle(client, ID, signal)).toEqual({ data: null, error: MALFORMED });
  });
});

describe('getTripVehicle', () => {
  const car = {
    make: 'Zephyrine',
    model: 'Moulin',
    category: 'compact',
    colour: 'grey',
    plate: 'X123',
  };

  it('asks for the trip and reads the car, its plate only when the server gives it', async () => {
    const { client, sent } = rpcClient(car);
    expect(await getTripVehicle(client, ID, signal)).toEqual({ data: { car }, error: null });
    expect(sent).toEqual([{ name: 'get_trip_vehicle', args: { p_trip_id: ID }, signal }]);
    const hidden = rpcClient({ ...car, plate: null });
    expect((await getTripVehicle(hidden.client, ID, signal)).data).toEqual({
      car: { ...car, plate: null },
    });
  });

  it('reads a trip with no car as none, and a malformed answer as unknown', async () => {
    expect(await getTripVehicle(rpcClient(null).client, ID, signal)).toEqual({
      data: { car: null },
      error: null,
    });
    expect((await getTripVehicle(rpcClient({ make: 'x' }).client, ID, signal)).error).toEqual(
      MALFORMED,
    );
  });
});
