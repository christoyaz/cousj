// X5's calls: which rows and which function they ask for, and what each answer becomes.
import { describe, expect, it } from 'vitest';
import { createClient, getEmergencySettings, getTripShareCard, type Database } from '../index.ts';

interface Sent {
  url: URL;
  body: string;
}

function client(status: number, body: unknown, sent: Sent[] = []) {
  return createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const request = new Request(input, init);
        sent.push({ url: new URL(request.url), body: await request.text() });
        return new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    },
  });
}

const signal = () => new AbortController().signal;
const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';

describe('getEmergencySettings', () => {
  it('reads the flag and the numbers, and only those two rows', async () => {
    const sent: Sent[] = [];
    const rows = [
      { key: 'features.urgence', value: true },
      { key: 'urgence.numbers', value: [{ number: '112', label: 'Police' }] },
    ];
    expect(await getEmergencySettings(client(200, rows, sent), signal())).toEqual({
      enabled: true,
      numbers: [{ number: '112', label: 'Police' }],
    });
    expect(sent[0]?.url.pathname).toBe('/rest/v1/app_settings');
    expect(sent[0]?.url.searchParams.get('key')).toBe('in.(features.urgence,urgence.numbers)');
  });

  it('gives null for a server error or an answer with no flag', async () => {
    expect(await getEmergencySettings(client(500, { message: 'x' }), signal())).toBeNull();
    expect(await getEmergencySettings(client(200, []), signal())).toBeNull();
  });
});

describe('getTripShareCard', () => {
  it('asks get_trip_share_card for the trip and parses the card', async () => {
    const sent: Sent[] = [];
    const card = {
      relation: 'driver',
      ref: 'CJ-1',
      direction: 'to_campus',
      campus_short_name: 'CST',
      area_label: 'Jounieh',
      departure_at: '2026-12-16T05:30:00+00:00',
      latest_arrival_at: null,
      passenger_names: [],
    };
    const answer = await getTripShareCard(client(200, card, sent), TRIP, signal());
    expect(answer.data?.ref).toBe('CJ-1');
    expect(sent[0]?.url.pathname).toBe('/rest/v1/rpc/get_trip_share_card');
    expect(JSON.parse(sent[0]?.body ?? '{}')).toEqual({ p_trip_id: TRIP });
  });

  it('gives an error for a refusal and for a malformed card', async () => {
    const refused = { code: 'PT404', message: 'not_found', details: '{}', hint: null };
    expect((await getTripShareCard(client(404, refused), TRIP, signal())).data).toBeNull();
    expect((await getTripShareCard(client(200, {}), TRIP, signal())).error).not.toBeNull();
  });
});
