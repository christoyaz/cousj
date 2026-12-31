// The console's fuel price calls (B69; 06 §9.12): admin_list_fuel_prices, the decision on a held table and the entry
// by hand. Admins with MFA only; the server checks every rule (`stale_price`, `invalid_state`, `fuel_price_invalid`). The caller owns
// the time limit and passes its abort signal.
import {
  parseAdminFuelPrices,
  parseFuelDecision,
  parseRateRecorded,
  type FuelDecision,
  type FuelPrices,
  type RateRecorded,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** The part of a client adminListFuelPrices uses. */
export interface ListFuelClient {
  rpc(
    name: 'admin_list_fuel_prices',
    args: { p_before?: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The held table, one page of past prices (before a date, or the newest) and the fetch's health. */
export async function adminListFuelPrices(
  client: ListFuelClient,
  { before }: { before?: string },
  signal: AbortSignal,
): Promise<RpcResult<FuelPrices>> {
  const args = before === undefined ? {} : { p_before: before };
  const answer = await client.rpc('admin_list_fuel_prices', args).abortSignal(signal);
  return settle(answer, signal, parseAdminFuelPrices);
}

/** The part of a client adminDecideFuelPrice uses. */
export interface DecideFuelClient {
  rpc(
    name: 'admin_approve_fuel_price' | 'admin_reject_fuel_price',
    args: { p_fuel_price_id: number; p_reason: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** Applies or refuses a held table, named by any of its rows (audited). */
export async function adminDecideFuelPrice(
  client: DecideFuelClient,
  input: { fuelPriceId: number; reason: string; decision: 'approve' | 'reject' },
  signal: AbortSignal,
): Promise<RpcResult<FuelDecision>> {
  const answer = await client
    .rpc(`admin_${input.decision}_fuel_price`, {
      p_fuel_price_id: input.fuelPriceId,
      p_reason: input.reason,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseFuelDecision);
}

export interface FuelEntry {
  grade: 'ron95' | 'ron98' | 'diesel';
  priceLbpPer20l: number;
  effectiveOn: string;
  sourceUrl: string;
  /** Empty when the decision's number is not known. */
  decisionNo: string;
  reason: string;
}

/** The part of a client adminEnterFuelPrice uses. */
export interface EnterFuelClient {
  rpc(
    name: 'admin_enter_fuel_price',
    args: {
      p_grade: FuelEntry['grade'];
      p_price_lbp_per_20l: number;
      p_effective_on: string;
      p_source_url: string;
      p_decision_no: string;
      p_reason: string;
    },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** Records one grade's fuel price by hand, approved at once (audited). */
export async function adminEnterFuelPrice(
  client: EnterFuelClient,
  entry: FuelEntry,
  signal: AbortSignal,
): Promise<RpcResult<RateRecorded>> {
  const answer = await client
    .rpc('admin_enter_fuel_price', {
      p_grade: entry.grade,
      p_price_lbp_per_20l: entry.priceLbpPer20l,
      p_effective_on: entry.effectiveOn,
      p_source_url: entry.sourceUrl,
      p_decision_no: entry.decisionNo,
      p_reason: entry.reason,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseRateRecorded);
}
