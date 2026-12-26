// The two calls of M15b (05; 04 §8): each parsed with @cousj/schemas and settled as the other reads are.
import { describe, expect, it } from 'vitest';
import {
  createClient,
  getImpactSummary,
  setCommuteCounterfactual,
  type CommuteCounterfactualClient,
  type Database,
  type ImpactSummaryClient,
} from '../index.ts';

type Answer = { data: unknown; error: unknown; status: number };

function rpcClient(answer: Answer) {
  const calls: { name: string; args: unknown }[] = [];
  const client = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: () => {
        calls.push({ name, args });
        return Promise.resolve(answer);
      },
    }),
  };
  return { client: client as ImpactSummaryClient & CommuteCounterfactualClient, calls };
}

const signal = () => new AbortController().signal;
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });

describe('getImpactSummary', () => {
  it('calls get_impact_summary and parses the answer', async () => {
    const { client, calls } = rpcClient(ok({ mine: null, community: null, counterfactual: null }));
    expect(await getImpactSummary(client, signal())).toEqual({
      data: { mine: null, community: null, counterfactual: null },
      error: null,
    });
    expect(calls).toEqual([{ name: 'get_impact_summary', args: undefined }]);
  });

  it('a malformed answer is unknown', async () => {
    const { client } = rpcClient(ok({ mine: { rides: 1 } }));
    expect((await getImpactSummary(client, signal())).error?.code).toBe('unknown');
  });

  it("the server's refusal comes back parsed", async () => {
    const { client } = rpcClient({
      data: null,
      error: { message: 'account_inactive', code: 'P0001', details: null, hint: null },
      status: 400,
    });
    expect((await getImpactSummary(client, signal())).error?.code).toBe('account_inactive');
  });
});

describe('setCommuteCounterfactual', () => {
  it('sends the answer and gives back what was stored', async () => {
    const { client, calls } = rpcClient(ok({ counterfactual: 'dropped_off' }));
    expect(await setCommuteCounterfactual(client, 'dropped_off', signal())).toEqual({
      data: 'dropped_off',
      error: null,
    });
    expect(calls).toEqual([
      { name: 'set_commute_counterfactual', args: { p_answer: 'dropped_off' } },
    ]);
  });

  it('a stored answer other than the one sent is a fault', async () => {
    const { client } = rpcClient(ok({ counterfactual: 'walk_other' }));
    expect((await setCommuteCounterfactual(client, 'drive_alone', signal())).error?.code).toBe(
      'unknown',
    );
  });

  it('a typed SupabaseClient has both calls', () => {
    const real = createClient<Database>('http://127.0.0.1:54321', 'sb_publishable_test');
    const read: ImpactSummaryClient = real;
    const write: CommuteCounterfactualClient = real;
    expect([read, write]).toHaveLength(2);
  });
});
