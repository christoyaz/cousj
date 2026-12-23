// The console's Campuses calls (C07; 06 §9.7, §10): the list, the save of a campus, the places of a campus, the save
// of a place and its opening or closing. Each goes under the caller's abort signal with the arguments the server
// names, and settles as the other reads do (the server's parsed error, a fault, or `unknown` on a malformed answer).
import { describe, expect, it } from 'vitest';
import {
  adminListCampuses,
  adminListPlaces,
  adminSetPlaceActive,
  adminUpsertCampus,
  adminUpsertPlace,
  type CampusClient,
} from '../index.ts';

const CAMPUS = '00000000-0000-4000-8000-0000000000c1';
const PLACE = '00000000-0000-4000-8000-0000000000d1';
const AT = '2026-12-22T08:00:00+00:00';
const campus = {
  id: CAMPUS,
  code: 'CST',
  name: 'Science and Technology Campus',
  short_name: 'CST Mar Roukoz',
  aliases: [],
  address: 'Mar Roukoz',
  location: { type: 'Point', coordinates: [35.55, 33.88] },
  geofence: null,
  geofence_kind: 'fallback',
  active: true,
  sort: 3,
  updated_at: AT,
};
const place = {
  id: PLACE,
  name: 'Main gate',
  kind: 'campus_gate',
  locality: 'Mar Roukoz',
  district: 'Metn',
  location: { type: 'Point', coordinates: [35.5502, 33.8801] },
  campus_id: CAMPUS,
  campus_code: 'CST',
  active: true,
  updated_at: AT,
};

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;
const done =
  (data: unknown): Answer =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });

function rpcClient(answer: Answer) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: CampusClient = {
    rpc: (name, args) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push({ name, args, signal });
        return answer();
      },
    }),
  };
  return { client, calls };
}

const signal = new AbortController().signal;
const refusal =
  (message: string, status = 409, details: unknown = null): Answer =>
  () =>
    Promise.resolve({
      data: null,
      error: { code: `PT${String(status)}`, message, details, hint: `errors.${message}` },
      status,
    });

describe('adminListCampuses', () => {
  it('calls admin_list_campuses with no argument and parses the rows', async () => {
    const rows = [{ ...campus, trips_next_7d: 1, active_series: 0, open_pins: 0, active_gates: 2 }];
    const { client, calls } = rpcClient(done(rows));
    expect(await adminListCampuses(client, signal)).toEqual({ data: rows, error: null });
    expect(calls).toEqual([{ name: 'admin_list_campuses', args: undefined, signal }]);
  });

  it('settles forbidden as its parsed error and a malformed answer as unknown', async () => {
    const forbidden = await adminListCampuses(rpcClient(refusal('forbidden', 403)).client, signal);
    expect(forbidden.error?.code).toBe('forbidden');
    const bad = await adminListCampuses(rpcClient(done({ not: 'a list' })).client, signal);
    expect(bad.error?.code).toBe('unknown');
  });
});

describe('adminUpsertCampus', () => {
  it('sends only the keys given, the version read and the reason', async () => {
    const { client, calls } = rpcClient(done(campus));
    const result = await adminUpsertCampus(
      client,
      {
        campus: { id: CAMPUS, name: 'Science and Technology' },
        expectedUpdatedAt: AT,
        reason: 'Fix the name',
      },
      signal,
    );
    expect(result).toEqual({ data: campus, error: null });
    expect(calls).toEqual([
      {
        name: 'admin_upsert_campus',
        args: {
          p_campus: { id: CAMPUS, name: 'Science and Technology' },
          p_expected_updated_at: AT,
          p_reason: 'Fix the name',
        },
        signal,
      },
    ]);
  });

  it('sends a null version to create a campus', async () => {
    const { client, calls } = rpcClient(done(campus));
    await adminUpsertCampus(
      client,
      { campus: { code: 'CST', name: 'Science' }, expectedUpdatedAt: null, reason: 'A new campus' },
      signal,
    );
    expect(calls[0]?.args).toMatchObject({ p_expected_updated_at: null });
  });

  it('keeps the params of a refusal: campus_in_use carries its counts', async () => {
    const inUse = await adminUpsertCampus(
      rpcClient(refusal('campus_in_use', 409, '{"count":3,"trips":2,"series":1,"pins":0}')).client,
      { campus: { id: CAMPUS, active: false }, expectedUpdatedAt: AT, reason: 'Closing it' },
      signal,
    );
    expect(inUse.error?.code).toBe('campus_in_use');
    expect(inUse.error?.params).toEqual({ count: 3, trips: 2, series: 1, pins: 0 });
  });

  it('settles a malformed answer as unknown', async () => {
    const result = await adminUpsertCampus(
      rpcClient(done({ id: CAMPUS })).client,
      { campus: { id: CAMPUS, sort: 1 }, expectedUpdatedAt: AT, reason: 'Order the list' },
      signal,
    );
    expect(result.error?.code).toBe('unknown');
  });
});

describe('adminListPlaces', () => {
  it('sends the campus and the kind, and no argument for neither', async () => {
    const { client, calls } = rpcClient(done([place]));
    const result = await adminListPlaces(client, { campusId: CAMPUS, kind: 'campus_gate' }, signal);
    expect(result).toEqual({ data: [place], error: null });
    await adminListPlaces(client, {}, signal);
    expect(calls.map((call) => call.args)).toEqual([
      { p_campus_id: CAMPUS, p_kind: 'campus_gate' },
      {},
    ]);
    expect(calls.every((call) => call.name === 'admin_list_places' && call.signal === signal)).toBe(
      true,
    );
  });

  it('settles a malformed answer as unknown', async () => {
    const result = await adminListPlaces(rpcClient(done([{ id: PLACE }])).client, {}, signal);
    expect(result.error?.code).toBe('unknown');
  });
});

describe('adminUpsertPlace', () => {
  it('sends the place object, the version and the reason', async () => {
    const { client, calls } = rpcClient(done(place));
    const result = await adminUpsertPlace(
      client,
      {
        place: { id: PLACE, name: 'North gate' },
        expectedUpdatedAt: AT,
        reason: 'Renamed on site',
      },
      signal,
    );
    expect(result).toEqual({ data: place, error: null });
    expect(calls[0]).toEqual({
      name: 'admin_upsert_place',
      args: {
        p_place: { id: PLACE, name: 'North gate' },
        p_expected_updated_at: AT,
        p_reason: 'Renamed on site',
      },
      signal,
    });
  });

  it('keeps gate_too_far with its distance and its limit', async () => {
    const result = await adminUpsertPlace(
      rpcClient(refusal('gate_too_far', 400, '{"distance_m":1200,"max_m":1000}')).client,
      { place: { kind: 'campus_gate' }, expectedUpdatedAt: null, reason: 'A new gate here' },
      signal,
    );
    expect(result.error?.code).toBe('gate_too_far');
    expect(result.error?.params).toEqual({ distance_m: 1200, max_m: 1000 });
  });
});

describe('adminUpsertPlace, a malformed answer', () => {
  it('settles as unknown', async () => {
    const result = await adminUpsertPlace(
      rpcClient(done({ id: PLACE })).client,
      {
        place: { id: PLACE, name: 'North gate' },
        expectedUpdatedAt: AT,
        reason: 'Renamed on site',
      },
      signal,
    );
    expect(result.error?.code).toBe('unknown');
  });
});

describe('adminSetPlaceActive', () => {
  it('sends the place, the new state and the reason', async () => {
    const closed = { ...place, active: false };
    const { client, calls } = rpcClient(done(closed));
    const result = await adminSetPlaceActive(
      client,
      { placeId: PLACE, active: false, reason: 'The gate is closed' },
      signal,
    );
    expect(result).toEqual({ data: closed, error: null });
    expect(calls[0]).toEqual({
      name: 'admin_set_place_active',
      args: { p_place_id: PLACE, p_active: false, p_reason: 'The gate is closed' },
      signal,
    });
  });

  it('sends active true to open a place again', async () => {
    const { client, calls } = rpcClient(done(place));
    await adminSetPlaceActive(
      client,
      { placeId: PLACE, active: true, reason: 'The gate is open' },
      signal,
    );
    expect(calls[0]?.args).toEqual({
      p_place_id: PLACE,
      p_active: true,
      p_reason: 'The gate is open',
    });
  });

  it('settles a malformed answer as unknown', async () => {
    const result = await adminSetPlaceActive(
      rpcClient(done('ok')).client,
      { placeId: PLACE, active: true, reason: 'Open again please' },
      signal,
    );
    expect(result.error?.code).toBe('unknown');
  });
});
