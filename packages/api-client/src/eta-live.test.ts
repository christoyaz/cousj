import { describe, expect, it, vi } from 'vitest';
import { etaLive, type EtaLiveClient } from './eta-live.ts';

const SESSION = 'a3a00000-0000-4000-8000-000000000001';
const input = {
  sessionId: SESSION,
  pos: { lat: 33.923534, lng: 35.595124 },
  remainingSeqs: [1, 2],
};
const answer = { legs_s: [300], seqs: [null], kinds: ['campus'], tod_factor: 1, dwell_s: 60 };
const signal = new AbortController().signal;

function client(result: { data: unknown; error: unknown; response?: Response }) {
  const invoke = vi.fn(() => Promise.resolve(result));
  return { invoke, api: { functions: { invoke } } as unknown as EtaLiveClient };
}

describe('etaLive', () => {
  it('posts the session, the position at 5 decimals and the seqs, and parses the legs', async () => {
    const { api, invoke } = client({ data: answer, error: null });
    const result = await etaLive(api, input, signal);
    expect(invoke).toHaveBeenCalledWith('eta-live', {
      body: { session_id: SESSION, pos: { lat: 33.92353, lng: 35.59512 }, remaining_seqs: [1, 2] },
      signal,
    });
    expect(result.data?.legs).toEqual([{ seq: null, kind: 'campus', durationS: 300 }]);
  });

  it('answers a refusal as its code and a lost connection as network', async () => {
    const refused = client({
      data: null,
      error: new Error('non-2xx'),
      response: new Response(
        JSON.stringify({ code: 'PT429', message: 'rate_limited', details: '{}', hint: null }),
        { status: 429 },
      ),
    });
    expect((await etaLive(refused.api, input, signal)).error?.code).toBe('rate_limited');
    const lost = client({ data: null, error: new TypeError('fetch failed') });
    expect((await etaLive(lost.api, input, signal)).error?.code).toBe('network');
  });
});
