// The publish quote's port (05 M16; 03 §4.3 mode `publish`; B28 part 2b, wired in B28 part 3): publishQuoter sends
// trip-quote only the campus, the direction, the point and the departure (never a price: extra 3), under the
// caller's abort signal, and answers what M16 to M20 need. A refusal or a fault passes through unchanged. Without a
// departure there is nothing to ask: the server needs one, so no call is made. The client is a fake that answers as
// functions-js does.
import { initialPublishForm, type PublishForm } from '../form';
import { publishQuoter, seriesInput, tripInput } from '../publish-server';
import type { PublishQuoteRequest } from '../quote';

type Reply = { data: unknown; error: unknown; response?: Response };
type Call = { name: string; body: Record<string, unknown>; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockReply: () => Promise<Reply>;

jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    functions: {
      invoke: (name: string, options: { body: Record<string, unknown>; signal: AbortSignal }) => {
        mockCalls.push({ name, body: options.body, signal: options.signal });
        return mockReply();
      },
    },
  }),
}));

const CAMPUS = '8f0c1c52-8a57-4d0e-9a52-0d5d3a1f7b22';
const QUOTE_ID = '3f0c1c52-8a57-4d0e-9a52-0d5d3a1f7b11';
const SERVER_ANSWER = {
  quote_id: QUOTE_ID,
  expires_at: '2026-12-20T08:15:00+02:00',
  distance_m: 12345,
  duration_s: 1500,
  arrival_at: '2026-12-20T08:40:00+02:00',
  campus_eta_at: '2026-12-20T08:40:00+02:00',
  estimated: false,
  route: '_p~iF~ps|U',
};
const request = (patch: Partial<PublishQuoteRequest> = {}): PublishQuoteRequest => ({
  campusId: CAMPUS,
  direction: 'to_campus',
  point: { lat: 33.97512, lng: 35.61234 },
  departureAt: new Date('2026-12-20T05:00:00.000Z'),
  ...patch,
});

beforeEach(() => {
  mockCalls.length = 0;
  mockReply = () => Promise.resolve({ data: SERVER_ANSWER, error: null });
});

describe('publishQuoter', () => {
  it('asks trip-quote in mode publish with the points and the time, under the caller signal', async () => {
    const controller = new AbortController();
    await publishQuoter(request(), controller.signal);
    expect(mockCalls).toHaveLength(1);
    expect(mockCalls[0]?.name).toBe('trip-quote');
    expect(mockCalls[0]?.body).toEqual({
      mode: 'publish',
      campus_id: CAMPUS,
      direction: 'to_campus',
      point: { lat: 33.97512, lng: 35.61234 },
      departure_at: '2026-12-20T05:00:00.000Z',
    });
    expect(mockCalls[0]?.signal).toBe(controller.signal);
  });

  it('sends no price and no fuel figure (extra 3)', async () => {
    await publishQuoter(request(), new AbortController().signal);
    const keys = Object.keys(mockCalls[0]?.body ?? {});
    expect(keys.filter((key) => /price|fuel|cost|fare/i.test(key))).toEqual([]);
  });

  it('answers the quote id, the usual drive, the expiry and the route', async () => {
    const result = await publishQuoter(request(), new AbortController().signal);
    expect(result).toEqual({
      data: {
        quoteId: QUOTE_ID,
        durationS: 1500,
        expiresAt: '2026-12-20T08:15:00+02:00',
        route: '_p~iF~ps|U',
      },
      error: null,
    });
  });

  it('passes a parsed refusal through unchanged', async () => {
    mockReply = () =>
      Promise.resolve({
        data: null,
        error: new Error('Edge Function returned a non-2xx status code'),
        response: new Response(
          JSON.stringify({ code: 'PT400', message: 'pin_out_of_area', details: '{}' }),
          { status: 400 },
        ),
      });
    const result = await publishQuoter(request(), new AbortController().signal);
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('pin_out_of_area');
  });

  it('answers a network fault as the network error', async () => {
    mockReply = () => Promise.resolve({ data: null, error: new Error('Failed to fetch') });
    const result = await publishQuoter(request(), new AbortController().signal);
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('network');
  });

  it('answers a timeout when the caller aborted', async () => {
    const controller = new AbortController();
    mockReply = () => {
      controller.abort();
      return Promise.resolve({ data: null, error: new Error('The operation was aborted') });
    };
    const result = await publishQuoter(request(), controller.signal);
    expect(result.error?.code).toBe('timeout');
  });

  it('answers a malformed answer as an error, not a quote', async () => {
    mockReply = () => Promise.resolve({ data: { quote_id: 'nope' }, error: null });
    const result = await publishQuoter(request(), new AbortController().signal);
    expect(result.data).toBeNull();
    expect(result.error).not.toBeNull();
  });

  it('makes no call before the departure is chosen and answers invalid_input', async () => {
    const result = await publishQuoter(
      request({ departureAt: null }),
      new AbortController().signal,
    );
    expect(mockCalls).toHaveLength(0);
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('invalid_input');
  });
});

// What a complete draft sends (05 M20; 03 §4.2): a one-off trip carries its two instants; a weekly one carries the
// weekday of its day, the two local times and the first date, and no instant, no date list and no price.
describe('tripInput and seriesInput', () => {
  const NOW = new Date('2026-12-14T06:41:00Z');
  const form = (patch: Partial<PublishForm> = {}): PublishForm => ({
    ...initialPublishForm(NOW, CAMPUS),
    direction: 'to_campus',
    place: { label: 'Zouk Mosbeh', lat: 33.97512, lng: 35.61234 },
    day: '2026-12-21', // a Monday
    leaveAt: '07:25',
    arriveBy: '08:05',
    ...patch,
  });
  const REQUEST_ID = '7f9c2b1e-4a3d-4e5f-8a6b-9c0d1e2f3a4b';

  it('sends a one-off trip as its two instants', () => {
    expect(tripInput(form(), QUOTE_ID, REQUEST_ID)).toEqual({
      direction: 'to_campus',
      campusId: CAMPUS,
      pin: { lat: 33.97512, lng: 35.61234, label: 'Zouk Mosbeh' },
      departureAt: new Date('2026-12-21T05:25:00Z'),
      latestArrivalAt: new Date('2026-12-21T06:05:00Z'),
      seats: 3,
      routeQuoteId: QUOTE_ID,
      clientRequestId: REQUEST_ID,
    });
    expect(seriesInput(form(), QUOTE_ID, REQUEST_ID)).toBeNull();
  });

  it('sends a weekly trip as its weekday, its local times and its first date', () => {
    const weekly = form({ repeat: true });
    expect(seriesInput(weekly, QUOTE_ID, REQUEST_ID)).toEqual({
      direction: 'to_campus',
      campusId: CAMPUS,
      pin: { lat: 33.97512, lng: 35.61234, label: 'Zouk Mosbeh' },
      seats: 3,
      routeQuoteId: QUOTE_ID,
      clientRequestId: REQUEST_ID,
      repeat: {
        weekdays: [1],
        localDepartureTime: '07:25',
        localLatestArrivalTime: '08:05',
        startsOn: '2026-12-21',
      },
    });
    expect(tripInput(weekly, QUOTE_ID, REQUEST_ID)).toBeNull();
  });

  it('sends the Sunday as 7 and no promise for a trip from the campus', () => {
    const input = seriesInput(
      form({
        repeat: true,
        direction: 'from_campus',
        day: '2026-12-27',
        leaveAt: '17:30',
        arriveBy: null,
      }),
      QUOTE_ID,
      REQUEST_ID,
    );
    expect(input?.repeat).toEqual({
      weekdays: [7],
      localDepartureTime: '17:30',
      localLatestArrivalTime: null,
      startsOn: '2026-12-27',
    });
  });

  it('is null while a part is missing, as a one-off is', () => {
    expect(seriesInput(form({ repeat: true, leaveAt: null }), QUOTE_ID, REQUEST_ID)).toBeNull();
    expect(seriesInput(form({ repeat: true, arriveBy: null }), QUOTE_ID, REQUEST_ID)).toBeNull();
    expect(seriesInput(form({ repeat: true, place: null }), QUOTE_ID, REQUEST_ID)).toBeNull();
  });
});

describe('tripInput and seriesInput with a car (B57)', () => {
  const NOW = new Date('2026-12-14T06:41:00Z');
  const form: PublishForm = {
    ...initialPublishForm(NOW, CAMPUS),
    place: { lat: 33.9817, lng: 35.6267, label: 'Kaslik' },
    leaveAt: '12:00',
    arriveBy: '12:45',
    vehicleId: 'car-1',
  };

  it('carries the chosen car, one-off and weekly, and nothing for none', () => {
    expect(tripInput(form, QUOTE_ID, 'key')).toHaveProperty('vehicleId', 'car-1');
    expect(seriesInput({ ...form, repeat: true }, QUOTE_ID, 'key')).toHaveProperty(
      'vehicleId',
      'car-1',
    );
    expect(tripInput({ ...form, vehicleId: null }, QUOTE_ID, 'key')).not.toHaveProperty(
      'vehicleId',
    );
  });
});
