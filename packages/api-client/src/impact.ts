// The two calls of M15b "Your impact" (05; 04 §8): get_impact_summary() and set_commute_counterfactual(p_answer),
// each parsed with @cousj/schemas and settled as the first run's reads are (first-run-reads.ts).
import {
  parseCounterfactualSaved,
  parseImpactSummary,
  type CommuteCounterfactual,
  type ImpactSummary,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

export { COMMUTE_COUNTERFACTUALS } from '@cousj/schemas';
export type { CommuteCounterfactual, ImpactSummary, MyImpact } from '@cousj/schemas';

/** The part of a client getImpactSummary uses; a SupabaseClient typed with the generated Database has it. */
export interface ImpactSummaryClient {
  rpc(name: 'get_impact_summary'): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client setCommuteCounterfactual uses. */
export interface CommuteCounterfactualClient {
  rpc(
    name: 'set_commute_counterfactual',
    args: { p_answer: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The member's own figures and commute answer. */
export async function getImpactSummary(
  client: ImpactSummaryClient,
  signal: AbortSignal,
): Promise<RpcResult<ImpactSummary>> {
  return settle(
    await client.rpc('get_impact_summary').abortSignal(signal),
    signal,
    parseImpactSummary,
  );
}

/** Stores the commute answer; gives back the answer stored. */
export async function setCommuteCounterfactual(
  client: CommuteCounterfactualClient,
  answer: CommuteCounterfactual,
  signal: AbortSignal,
): Promise<RpcResult<CommuteCounterfactual>> {
  const reply = await client
    .rpc('set_commute_counterfactual', { p_answer: answer })
    .abortSignal(signal);
  return settle(reply, signal, (data) =>
    parseCounterfactualSaved(data) === answer ? answer : null,
  );
}
