// The driver's call to the eta-live Edge Function (B38b; 04 §5.6): the legs from the position through the stops still
// ahead. One call under the caller's abort signal, parsed with @cousj/schemas, its refusals settled as an RPC's.
// Nothing is logged or kept: the position leaves in this one body.
import { parseEtaLegs, type EtaLegs } from '@cousj/schemas';
import { settle, type RpcResult } from './first-run-reads.ts';

/** The part of a SupabaseClient etaLive uses. */
export interface EtaLiveClient {
  functions: {
    invoke(
      name: 'eta-live',
      options: { body: Record<string, unknown>; signal: AbortSignal },
    ): Promise<{ data: unknown; error: unknown; response?: Response }>;
  };
}

export interface EtaLiveInput {
  sessionId: string;
  pos: { lat: number; lng: number };
  remainingSeqs: number[];
}

const round5 = (n: number): number => Math.round(n * 1e5) / 1e5;

/** The error body: JSON when it is, else `{ message: <text> }` so a block page is told apart. */
async function bodyOf(response: Response): Promise<unknown> {
  let text = '';
  try {
    text = await response.text();
    return JSON.parse(text) as unknown;
  } catch {
    return { message: text };
  }
}

export async function etaLive(
  client: EtaLiveClient,
  input: EtaLiveInput,
  signal: AbortSignal,
): Promise<RpcResult<EtaLegs>> {
  const { data, error, response } = await client.functions.invoke('eta-live', {
    body: {
      session_id: input.sessionId,
      pos: { lat: round5(input.pos.lat), lng: round5(input.pos.lng) },
      remaining_seqs: input.remainingSeqs,
    },
    signal,
  });
  if (error !== null && error !== undefined) {
    if (response === undefined)
      return settle({ data: null, error, status: 0 }, signal, parseEtaLegs);
    return settle(
      { data: null, error: await bodyOf(response), status: response.status },
      signal,
      parseEtaLegs,
    );
  }
  // functions-js hands a body that is not JSON over as text: at 2xx that is a filter's page (05 §4.4).
  if (typeof data === 'string') {
    return settle({ data: null, error: { message: data }, status: 200 }, signal, parseEtaLegs);
  }
  return settle({ data, error: null, status: 200 }, signal, parseEtaLegs);
}
