// The reads of the test wallet (B83; 03 §4.11): get_wallet_summary(), list_wallet_holds() and
// list_wallet_history(p_cursor), each parsed with @cousj/schemas and settled as the other reads are.
import {
  parseWalletHistory,
  parseWalletHolds,
  parseWalletSummary,
  type WalletHistory,
  type WalletHold,
  type WalletSummary,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

export type { WalletEntry, WalletHistory, WalletHold, WalletSummary } from '@cousj/schemas';

/** The part of a client the wallet reads use; a SupabaseClient typed with the generated Database has it. */
export interface WalletClient {
  rpc(name: 'get_wallet_summary' | 'list_wallet_holds'): {
    abortSignal(signal: AbortSignal): Pending;
  };
  rpc(
    name: 'list_wallet_history',
    args: { p_cursor?: number },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The caller's balance and held money. */
export async function getWalletSummary(
  client: WalletClient,
  signal: AbortSignal,
): Promise<RpcResult<WalletSummary>> {
  return settle(
    await client.rpc('get_wallet_summary').abortSignal(signal),
    signal,
    parseWalletSummary,
  );
}

/** The seats whose money is set aside, the soonest ride first. */
export async function listWalletHolds(
  client: WalletClient,
  signal: AbortSignal,
): Promise<RpcResult<WalletHold[]>> {
  return settle(
    await client.rpc('list_wallet_holds').abortSignal(signal),
    signal,
    parseWalletHolds,
  );
}

/** One page of what changed the caller's money, newest first; null asks for the first page. */
export async function listWalletHistory(
  client: WalletClient,
  cursor: number | null,
  signal: AbortSignal,
): Promise<RpcResult<WalletHistory>> {
  const args = cursor === null ? {} : { p_cursor: cursor };
  return settle(
    await client.rpc('list_wallet_history', args).abortSignal(signal),
    signal,
    parseWalletHistory,
  );
}
