// B32's driver pin refine (04 §2.6; 03 §4.3): getPinRefine sends the trip and the pin ids, never a coordinate, to
// trip-quote's refine mode, and takes only an answer about the pins it asked. Fictitious ids only.
import { parsePinRefine } from '@cousj/schemas';
import { describe, expect, it } from 'vitest';
import { getPinRefine, type TripQuoteClient } from '../index.ts';

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const PIN = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const OTHER = '1b2c3d4e-5f60-4a1b-8c2d-3e4f5a6b7c8d';
const UNKNOWN = { data: null, error: { code: 'unknown', params: {}, hint: null } };

function fnClient(answer: { data?: unknown; error?: unknown; response?: Response }) {
  const sent: { name: string; body: unknown; signal: AbortSignal }[] = [];
  const client: TripQuoteClient = {
    functions: {
      invoke: (name, { body, signal }) => {
        sent.push({ name, body, signal });
        return Promise.resolve({ data: null, error: null, ...answer });
      },
    },
  };
  return { client, sent };
}

const result = (over: Record<string, unknown> = {}) => ({
  passenger_request_id: PIN,
  detour_s: 360,
  detour_min_display: 8,
  campus_eta_at: '2026-12-21T05:52:00.000Z',
  breaks_promise: true,
  ...over,
});
const signal = () => new AbortController().signal;

describe('getPinRefine', () => {
  it('sends the trip and the pin ids only, and reads the refined pins', async () => {
    const { client, sent } = fnClient({ data: { mode: 'refined', results: [result()] } });
    const abort = signal();
    const answer = await getPinRefine(client, TRIP, [PIN, OTHER], abort);
    expect(sent).toEqual([
      {
        name: 'trip-quote',
        body: { mode: 'refine', trip_id: TRIP, passenger_request_ids: [PIN, OTHER] },
        signal: abort,
      },
    ]);
    expect(answer).toEqual({
      data: {
        mode: 'refined',
        results: [
          {
            id: PIN,
            detourS: 360,
            detourMin: 8,
            campusEtaAt: '2026-12-21T05:52:00.000Z',
            breaksPromise: true,
          },
        ],
      },
      error: null,
    });
  });

  it('asks about ten pins at most, the first ones', async () => {
    const ids = Array.from(
      { length: 12 },
      (_, i) => `00000000-0000-4000-8000-0000000000${String(10 + i)}`,
    );
    const { client, sent } = fnClient({ data: { mode: 'refined', results: [] } });
    await getPinRefine(client, TRIP, ids, signal());
    expect(sent[0]?.body).toEqual({
      mode: 'refine',
      trip_id: TRIP,
      passenger_request_ids: ids.slice(0, 10),
    });
  });

  it('takes a pin with no campus time, as every trip from a campus answers', async () => {
    const { client } = fnClient({
      data: { mode: 'refined', results: [result({ campus_eta_at: null })] },
    });
    const answer = await getPinRefine(client, TRIP, [PIN], signal());
    expect(answer.data?.results[0]).toMatchObject({ id: PIN, campusEtaAt: null });
  });

  it('refuses more rows than one call may ask', () => {
    const rows = (count: number) =>
      Array.from({ length: count }, (_, i) =>
        result({ passenger_request_id: `00000000-0000-4000-8000-0000000000${String(10 + i)}` }),
      );
    expect(parsePinRefine({ mode: 'refined', results: rows(10) })?.results).toHaveLength(10);
    expect(parsePinRefine({ mode: 'refined', results: rows(11) })).toBeNull();
  });

  it.each([
    ['a pin it did not ask', [result({ passenger_request_id: OTHER })]],
    ['one pin twice', [result(), result()]],
    ['a negative detour', [result({ detour_s: -1 })]],
    ['no flag', [result({ breaks_promise: undefined })]],
  ])('refuses %s', async (_name, results) => {
    const { client } = fnClient({ data: { mode: 'refined', results } });
    expect(await getPinRefine(client, TRIP, [PIN], signal())).toEqual(UNKNOWN);
  });

  it("keeps the function's refusal code", async () => {
    const response = new Response(
      JSON.stringify({ code: 'PT429', message: 'rate_limited', details: '{}', hint: null }),
      { status: 429 },
    );
    const { client } = fnClient({ error: new Error('non-2xx'), response });
    expect((await getPinRefine(client, TRIP, [PIN], signal())).error?.code).toBe('rate_limited');
  });
});
