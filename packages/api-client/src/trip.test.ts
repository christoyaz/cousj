// B28's typed calls (03 §4.2, §4.1; 05 M20, M21, M26, M38; 09 §2.6: every answer is parsed with
// @cousj/schemas before the app sees it): publish_trip (one-off), get_trip (the driver's page) and
// record_consent (the live-location grant M38 sends). Each is one call under the caller's abort signal and
// settles as the first run's calls do: the parsed answer, the server's parsed error, or a fault on the way,
// never both. publishTrip sends the instants as ISO strings, the client's idempotency key, and nothing the
// server computes or a later step adds: no price, no fuel figure, the driver's own car only when chosen (CLAUDE.md, extra 3).
import { describe, expect, it, vi } from 'vitest';
import {
  createClient,
  getTrip,
  listCampuses,
  listCampusPoints,
  publishSeries,
  publishTrip,
  recordConsent,
  type ConsentClient,
  type Database,
  type PublishSeriesInput,
  type PublishTripClient,
  type PublishTripInput,
  type RpcResult,
  type TripClient,
  withdrawConsent,
} from '../index.ts';

type Client = PublishTripClient & TripClient & ConsentClient;
type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const CAMPUS = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const DRIVER = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
const QUOTE = '3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f';
const IDEMPOTENCY = '4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a';

const input: PublishTripInput = {
  direction: 'to_campus',
  campusId: CAMPUS,
  pin: { lat: 33.95123, lng: 35.62456, label: 'Zouk Mosbeh' },
  departureAt: new Date('2026-12-16T05:30:00Z'),
  latestArrivalAt: new Date('2026-12-16T05:55:00Z'),
  seats: 3,
  routeQuoteId: QUOTE,
  clientRequestId: IDEMPOTENCY,
};

const published = {
  series_id: null,
  trip_ids: [TRIP],
  first_departure_at: '2026-12-16T05:30:00+00:00',
};

const driverTrip = {
  relation: 'driver',
  id: TRIP,
  status: 'scheduled',
  is_full: false,
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
  departure_at: '2026-12-16T05:30:00+00:00',
  latest_arrival_at: '2026-12-16T05:55:00+00:00',
  planned_arrival_at: '2026-12-16T05:52:00+00:00',
  seats_total: 3,
  seats_left: 3,
  edit_seq: 1,
  route_version: 0,
  route_status: 'ready',
  notes: null,
  route: null,
  driver: { id: DRIVER, first_name: 'Maya', last_name: 'Khoury', verified: false },
  stops: [],
  co_riders: [],
  pending_requests_count: 0,
};

/** One call, with what it sends, a good answer as the migration builds it, and how the server refuses it. */
interface Call {
  name: string;
  call: (client: Client, signal: AbortSignal) => Promise<RpcResult<unknown>>;
  args: Record<string, unknown>;
  answer: unknown;
  malformed: unknown[];
  refused: { code: string; status: number; params: Record<string, unknown> };
}

const calls: Call[] = [
  {
    name: 'publish_trip',
    call: (client, signal) => publishTrip(client, input, signal),
    args: {
      p_direction: 'to_campus',
      p_campus_id: CAMPUS,
      p_pin_lat: 33.95123,
      p_pin_lng: 35.62456,
      p_pin_label: 'Zouk Mosbeh',
      p_departure_at: '2026-12-16T05:30:00.000Z',
      p_latest_arrival_at: '2026-12-16T05:55:00.000Z',
      p_seats: 3,
      p_route_quote_id: QUOTE,
      p_client_request_id: IDEMPOTENCY,
    },
    answer: published,
    malformed: [null, { ...published, trip_ids: [] }, { ...published, first_departure_at: 'soon' }],
    refused: { code: 'live_consent_required', status: 409, params: { purpose: 'live_location' } },
  },
  {
    name: 'get_trip',
    call: (client, signal) => getTrip(client, TRIP, signal),
    args: { p_trip_id: TRIP },
    answer: driverTrip,
    malformed: [null, { ...driverTrip, relation: 'requester' }, { ...driverTrip, seats_total: 0 }],
    refused: { code: 'not_found', status: 404, params: { field: 'trip_id' } },
  },
  {
    name: 'record_consent',
    call: (client, signal) => recordConsent(client, 'live_location', 'live_location@v2', signal),
    args: { p_purpose: 'live_location', p_text_version: 'live_location@v2', p_action: 'grant' },
    answer: { purpose: 'live_location', action: 'grant', recorded: true },
    malformed: [
      null,
      { purpose: 'notifications', action: 'grant', recorded: true },
      { purpose: 'live_location', action: 'withdraw', recorded: true },
    ],
    refused: {
      code: 'invalid_input',
      status: 400,
      params: { field: 'text_version', rule: 'stale_version' },
    },
  },
  {
    // B43 M59: a withdrawal names the version its grant named (03 §4.1).
    name: 'record_consent',
    call: (client, signal) => withdrawConsent(client, 'live_location', 'live_location@v2', signal),
    args: { p_purpose: 'live_location', p_text_version: 'live_location@v2', p_action: 'withdraw' },
    answer: { purpose: 'live_location', action: 'withdraw', recorded: true },
    malformed: [
      null,
      { purpose: 'notifications', action: 'withdraw', recorded: true },
      { purpose: 'live_location', action: 'grant', recorded: true },
    ],
    refused: {
      code: 'invalid_input',
      status: 400,
      params: { field: 'text_version', rule: 'stale_version' },
    },
  },
];

function rpcClient(answer: Answer) {
  const sent: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const call = (name: string, args?: unknown) => ({
    abortSignal: (signal: AbortSignal) => {
      sent.push({ name, args, signal });
      return answer();
    },
  });
  const client: Client = { rpc: call };
  return { client, sent };
}

const ok =
  (data: unknown): Answer =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });
const raised = (code: string, status: number, params: object, data: unknown = null): Answer => {
  const error = { code: `PT${String(status)}`, message: code, details: JSON.stringify(params) };
  return () => Promise.resolve({ data, error: { ...error, hint: `errors.${code}` }, status });
};
const unknownError = { code: 'unknown', params: {}, hint: null };

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function realClient(fetch: Fetch) {
  return createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch },
  });
}

describe.each(calls)('$name', (c) => {
  it("sends its arguments once, under the caller's signal, and parses the answer", async () => {
    const controller = new AbortController();
    const { client, sent } = rpcClient(ok(c.answer));
    const result = await c.call(client, controller.signal);
    expect(result.error).toBeNull();
    expect(result.data).not.toBeNull();
    expect(sent.map(({ name, args }) => ({ name, args }))).toEqual([
      { name: c.name, args: c.args },
    ]);
    expect(sent[0]?.signal).toBe(controller.signal);
  });

  it("returns the server's refusal with its values", async () => {
    const { code, status, params } = c.refused;
    const result = await c.call(
      rpcClient(raised(code, status, params)).client,
      new AbortController().signal,
    );
    expect(result).toEqual({ data: null, error: { code, params, hint: `errors.${code}` } });
  });

  it('returns the unknown error on a malformed answer, and an error wins beside a good answer', async () => {
    const signal = new AbortController().signal;
    for (const data of c.malformed) {
      expect(await c.call(rpcClient(ok(data)).client, signal)).toEqual({
        data: null,
        error: unknownError,
      });
    }
    const { code, status, params } = c.refused;
    const both = await c.call(rpcClient(raised(code, status, params, c.answer)).client, signal);
    expect(both.data).toBeNull();
    expect(both.error?.code).toBe(code);
  });

  it('goes through the real client as one POST of its arguments', async () => {
    const posted: { path: string; method: string | undefined; body: unknown }[] = [];
    const server: Fetch = (request, init) => {
      const url = request instanceof Request ? request.url : request.toString();
      const raw = init?.body;
      posted.push({
        path: new URL(url).pathname,
        method: init?.method,
        body: typeof raw === 'string' ? (JSON.parse(raw) as unknown) : null,
      });
      return Promise.resolve(
        new Response(JSON.stringify(c.answer), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    };
    const result = await c.call(realClient(server), new AbortController().signal);
    expect(result.error).toBeNull();
    expect(posted).toEqual([{ path: `/rest/v1/rpc/${c.name}`, method: 'POST', body: c.args }]);
  });

  it('is network on a failed fetch and timeout when the caller aborts, through the real client', async () => {
    const offline: Fetch = () => Promise.reject(new TypeError('Network request failed'));
    expect(await c.call(realClient(offline), new AbortController().signal)).toEqual({
      data: null,
      error: { code: 'network', params: {}, hint: null, status: 0 },
    });
    const controller = new AbortController();
    controller.abort();
    const aborted: Fetch = () =>
      Promise.reject(new DOMException('This operation was aborted', 'AbortError'));
    expect(await c.call(realClient(aborted), controller.signal)).toEqual({
      data: null,
      error: { code: 'timeout', params: {}, hint: null, status: 0 },
    });
  });
});

describe('publishTrip', () => {
  it('sends no promise for a trip from the campus', async () => {
    const { client, sent } = rpcClient(ok(published));
    const from: PublishTripInput = { ...input, direction: 'from_campus', latestArrivalAt: null };
    await publishTrip(client, from, new AbortController().signal);
    expect(sent[0]?.args).toMatchObject({ p_direction: 'from_campus' });
    expect(sent[0]?.args).not.toHaveProperty('p_latest_arrival_at');
  });

  it('sends nothing the server computes or a later step adds', async () => {
    const { client, sent } = rpcClient(ok(published));
    await publishTrip(client, input, new AbortController().signal);
    const keys = Object.keys(sent[0]?.args ?? {});
    for (const key of [
      'p_price_mode',
      'p_price_cap_minor',
      'p_vehicle_id',
      'p_instant_booking',
      'p_repeat',
      'p_notes',
    ]) {
      expect(keys).not.toContain(key);
    }
  });

  it('refuses an answer that is not this one-off publish: one trip, no series, the departure sent', async () => {
    const two = { ...published, trip_ids: [TRIP, DRIVER] };
    expect(
      await publishTrip(rpcClient(ok(two)).client, input, new AbortController().signal),
    ).toEqual({ data: null, error: unknownError });
    const later = { ...published, first_departure_at: '2026-12-16T06:30:00+00:00' };
    expect(
      await publishTrip(rpcClient(ok(later)).client, input, new AbortController().signal),
    ).toEqual({ data: null, error: unknownError });
    // The same instant written with another offset is the same departure.
    const beirut = { ...published, first_departure_at: '2026-12-16T07:30:00+02:00' };
    expect(
      (await publishTrip(rpcClient(ok(beirut)).client, input, new AbortController().signal)).error,
    ).toBeNull();
    const series = { ...published, series_id: QUOTE };
    expect(
      await publishTrip(rpcClient(ok(series)).client, input, new AbortController().signal),
    ).toEqual({ data: null, error: unknownError });
  });
});

describe('publishTrip with a car (B57)', () => {
  it('sends the car when one is chosen, and no argument for none', async () => {
    const abortSignal = vi.fn().mockResolvedValue({ data: null, error: null });
    const rpc = vi.fn<(name: 'publish_trip', args: object) => { abortSignal: typeof abortSignal }>(
      () => ({
        abortSignal,
      }),
    );
    const signal = new AbortController().signal;
    await publishTrip({ rpc }, { ...input, vehicleId: 'car-1' }, signal);
    await publishTrip({ rpc }, { ...input, vehicleId: null }, signal);
    const repeat = {
      weekdays: [1],
      localDepartureTime: '07:25',
      localLatestArrivalTime: '08:05',
      startsOn: '2026-12-21',
    };
    await publishSeries({ rpc }, { ...input, repeat, vehicleId: 'car-1' }, signal);
    expect(rpc.mock.calls[0]?.[1]).toHaveProperty('p_vehicle_id', 'car-1');
    expect(rpc.mock.calls[1]?.[1]).not.toHaveProperty('p_vehicle_id');
    expect(rpc.mock.calls[2]?.[1]).toHaveProperty('p_vehicle_id', 'car-1');
  });
});

describe('getTrip', () => {
  it('reads the page of the trip asked for, whatever the case of its id', async () => {
    const result = await getTrip(
      rpcClient(ok(driverTrip)).client,
      TRIP.toUpperCase(),
      new AbortController().signal,
    );
    expect(result.data?.id).toBe(TRIP);
  });

  it("reads a booked passenger's page (B38; 02 §7.1)", async () => {
    const page = {
      relation: 'passenger',
      id: TRIP,
      status: 'scheduled',
      is_full: false,
      direction: 'from_campus',
      campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
      departure_at: '2026-12-21T05:20:00+00:00',
      latest_arrival_at: null,
      seats_left: 2,
      edit_seq: 0,
      route_version: 1,
      notes: null,
      route: null,
      driver: null,
      stops: [],
      co_riders: [],
      my_booking: {
        id: QUOTE,
        status: 'confirmed',
        pickup_label: 'CST',
        planned_eta_at: null,
        promised_at: null,
        changed: false,
      },
    };
    const read = (answer: unknown) =>
      getTrip(rpcClient(ok(answer)).client, TRIP, new AbortController().signal);
    expect((await read(page)).data).toMatchObject({
      relation: 'passenger',
      id: TRIP,
      myBooking: { id: QUOTE },
    });
    expect(await read({ ...page, id: DRIVER })).toEqual({ data: null, error: unknownError });
  });

  it('refuses the page of another trip than the one asked for', async () => {
    const other = { ...driverTrip, id: DRIVER };
    expect(await getTrip(rpcClient(ok(other)).client, TRIP, new AbortController().signal)).toEqual({
      data: null,
      error: unknownError,
    });
  });
});

describe('listCampuses', () => {
  const row = {
    id: CAMPUS,
    code: 'CST',
    name: 'Campus des sciences et technologies',
    short_name: 'CST Mar Roukoz',
    aliases: [],
    address: 'Mkalles, Mar Roukoz',
    sort: 1,
  };

  const serve =
    (body: unknown, urls: string[] = []): Fetch =>
    (request) => {
      urls.push(request instanceof Request ? request.url : request.toString());
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    };

  it("reads the active rows by sort, the picker's columns only", async () => {
    const urls: string[] = [];
    expect(
      await listCampuses(realClient(serve([row], urls)), new AbortController().signal),
    ).toEqual({
      data: [row],
      error: null,
    });
    expect(urls).toHaveLength(1);
    const url = new URL(urls[0] ?? '');
    expect(url.pathname).toBe('/rest/v1/campuses');
    expect(url.searchParams.get('select')).toBe('id,code,name,short_name,aliases,address,sort');
    expect(url.searchParams.get('active')).toBe('eq.true');
    expect(url.searchParams.get('order')).toBe('sort.asc');
  });

  it('is unknown on a malformed list, and timeout once the caller aborts', async () => {
    const signal = new AbortController().signal;
    expect(await listCampuses(realClient(serve([{ ...row, id: 'cst' }])), signal)).toEqual({
      data: null,
      error: unknownError,
    });
    // A refusal from the table read settles as an RPC's does: a body that is not one of ours is `unknown`.
    const expired = (): Promise<Response> =>
      Promise.resolve(
        new Response(JSON.stringify({ code: 'PGRST301', message: 'JWT expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    expect(await listCampuses(realClient(expired), signal)).toEqual({
      data: null,
      error: unknownError,
    });
    // postgrest-js retries a failed GET with a back-off, so a read cut off by the network ends at the
    // caller's time limit, as `timeout`.
    const controller = new AbortController();
    controller.abort();
    const aborted: Fetch = () =>
      Promise.reject(new DOMException('This operation was aborted', 'AbortError'));
    expect(await listCampuses(realClient(aborted), controller.signal)).toEqual({
      data: null,
      error: { code: 'timeout', params: {}, hint: null, status: 0 },
    });
  });
});

// B29 (03 §4.2 steps 3, 6 to 9; SE-1): a weekly repeat. The client sends the weekday, the two local times and the
// first date, never an instant, a date list or a price: the server makes the dates (CLAUDE.md, extra 3).
describe('publishSeries', () => {
  const SERIES = '5e6f7a8b-9c0d-4e1f-8a2b-4c5d6e7f8a9b';
  const series: PublishSeriesInput = {
    direction: 'to_campus',
    campusId: CAMPUS,
    pin: { lat: 33.95123, lng: 35.62456, label: 'Zouk Mosbeh' },
    seats: 3,
    routeQuoteId: QUOTE,
    clientRequestId: IDEMPOTENCY,
    repeat: {
      weekdays: [1],
      localDepartureTime: '07:25',
      localLatestArrivalTime: '08:05',
      startsOn: '2026-12-21',
    },
  };
  const weekly = {
    series_id: SERIES,
    trip_ids: [TRIP],
    first_departure_at: '2026-12-21T05:25:00+00:00',
  };
  const signal = () => new AbortController().signal;

  it('sends the repeat and no one-off time', async () => {
    const { client, sent } = rpcClient(ok(weekly));
    const result = await publishSeries(client, series, signal());
    expect(sent[0]?.name).toBe('publish_trip');
    expect(sent[0]?.args).toEqual({
      p_direction: 'to_campus',
      p_campus_id: CAMPUS,
      p_pin_lat: 33.95123,
      p_pin_lng: 35.62456,
      p_pin_label: 'Zouk Mosbeh',
      p_repeat: {
        weekdays: [1],
        local_departure_time: '07:25',
        local_latest_arrival_time: '08:05',
        starts_on: '2026-12-21',
      },
      p_seats: 3,
      p_route_quote_id: QUOTE,
      p_client_request_id: IDEMPOTENCY,
    });
    expect(result).toEqual({
      data: { seriesId: SERIES, tripIds: [TRIP], firstDepartureAt: '2026-12-21T05:25:00+00:00' },
      error: null,
    });
  });

  it('sends a null promise for a trip from the campus', async () => {
    const { client, sent } = rpcClient(ok(weekly));
    await publishSeries(
      client,
      {
        ...series,
        direction: 'from_campus',
        repeat: { ...series.repeat, localLatestArrivalTime: null },
      },
      signal(),
    );
    expect(sent[0]?.args).toMatchObject({
      p_repeat: { local_departure_time: '07:25', local_latest_arrival_time: null },
    });
  });

  it('takes a series that has no trip yet: it starts later, or every date was skipped', async () => {
    const later = { series_id: SERIES, trip_ids: [], first_departure_at: null };
    expect(await publishSeries(rpcClient(ok(later)).client, series, signal())).toEqual({
      data: { seriesId: SERIES, tripIds: [], firstDepartureAt: null },
      error: null,
    });
  });

  it('refuses an answer with no series: a repeat makes one', async () => {
    const oneOff = { ...weekly, series_id: null };
    expect(await publishSeries(rpcClient(ok(oneOff)).client, series, signal())).toEqual({
      data: null,
      error: unknownError,
    });
  });

  it('passes a refusal through, such as a quote that leaves at another time', async () => {
    const params = { field: 'p_route_quote_id', rule: 'quote_mismatch' };
    const { client } = rpcClient(raised('invalid_input', 400, params));
    const result = await publishSeries(client, series, signal());
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('invalid_input');
  });
});

describe('listCampusPoints', () => {
  const row = {
    id: CAMPUS,
    code: 'CST',
    short_name: 'CST Mar Roukoz',
    location: '0101000020E6100000B98D06F016C84140499D8026C2EE4040',
  };
  const serve =
    (body: unknown, urls: string[] = []): Fetch =>
    (request) => {
      urls.push(request instanceof Request ? request.url : request.toString());
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    };

  it('reads the active campuses by sort: id, code, short name and the point only', async () => {
    const urls: string[] = [];
    const result = await listCampusPoints(
      realClient(serve([row], urls)),
      new AbortController().signal,
    );
    expect(result).toEqual({
      data: [
        {
          id: CAMPUS,
          code: 'CST',
          shortName: 'CST Mar Roukoz',
          at: { lat: 33.8653, lng: 35.5632 },
        },
      ],
      error: null,
    });
    const url = new URL(urls[0] ?? '');
    expect(url.pathname).toBe('/rest/v1/campuses');
    expect(url.searchParams.get('select')).toBe('id,code,short_name,location');
    expect(url.searchParams.get('active')).toBe('eq.true');
    expect(url.searchParams.get('order')).toBe('sort.asc');
  });

  it('is unknown on a malformed list, keeping nothing the server sent', async () => {
    const signal = new AbortController().signal;
    expect(
      await listCampusPoints(realClient(serve([{ ...row, location: 'POINT(1 2)' }])), signal),
    ).toEqual({ data: null, error: unknownError });
  });
});

describe('publishTrip with a cost share choice (B71)', () => {
  it.each([
    [{ mode: 'free' } as const, { p_price_mode: 'free' }],
    [
      { mode: 'lowered', capMinor: 150 } as const,
      { p_price_mode: 'lowered', p_price_cap_minor: 150 },
    ],
  ])('sends %o', async (priceChoice, args) => {
    const { client, sent } = rpcClient(ok(published));
    await publishTrip(client, { ...input, priceChoice }, new AbortController().signal);
    expect(sent[0]?.args).toMatchObject(args);
    expect(Object.keys(sent[0]?.args ?? {}).filter((key) => key.startsWith('p_price'))).toEqual(
      Object.keys(args),
    );
  });
});

describe('publishSeries with a cost share choice (B71)', () => {
  it('sends it too', async () => {
    const abortSignal = vi.fn().mockResolvedValue({ data: null, error: null });
    const rpc = vi.fn<(name: 'publish_trip', args: object) => { abortSignal: typeof abortSignal }>(
      () => ({ abortSignal }),
    );
    const repeat = {
      weekdays: [1],
      localDepartureTime: '07:30',
      localLatestArrivalTime: '08:00',
      startsOn: '2026-12-21',
    };
    await publishSeries(
      { rpc },
      { ...input, repeat, priceChoice: { mode: 'free' } },
      new AbortController().signal,
    );
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_price_mode: 'free' });
  });
});
