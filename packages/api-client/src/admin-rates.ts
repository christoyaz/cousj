// The console's electricity and exchange rate calls (B69; 06 §9.12). Admins with MFA only; the server checks every
// value. The caller owns the time limit and passes its abort signal.
import {
  parseElectricityPrices,
  parseFxRates,
  parseRateRecorded,
  type ElectricityPrices,
  type FxRates,
  type RateRecorded,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** The part of a client the two lists use. */
export interface ListRatesClient {
  rpc(name: 'admin_list_electricity_prices' | 'admin_list_fx_rates'): {
    abortSignal(signal: AbortSignal): Pending;
  };
}

export async function adminListElectricityPrices(
  client: ListRatesClient,
  signal: AbortSignal,
): Promise<RpcResult<ElectricityPrices>> {
  const answer = await client.rpc('admin_list_electricity_prices').abortSignal(signal);
  return settle(answer, signal, parseElectricityPrices);
}

export async function adminListFxRates(
  client: ListRatesClient,
  signal: AbortSignal,
): Promise<RpcResult<FxRates>> {
  const answer = await client.rpc('admin_list_fx_rates').abortSignal(signal);
  return settle(answer, signal, parseFxRates);
}

export interface ElectricityEntry {
  periodMonth: string;
  tier: 'urban_below_700m' | 'rural_above_700m';
  priceLbpPerKwh: number;
  sourceUrl: string;
  reason: string;
}

export interface SetElectricityClient {
  rpc(
    name: 'admin_set_electricity_price',
    args: {
      p_period_month: string;
      p_tier: ElectricityEntry['tier'];
      p_price_lbp_per_kwh: number;
      p_source_url: string;
      p_reason: string;
    },
  ): { abortSignal(signal: AbortSignal): Pending };
}

export async function adminSetElectricityPrice(
  client: SetElectricityClient,
  entry: ElectricityEntry,
  signal: AbortSignal,
): Promise<RpcResult<RateRecorded>> {
  const answer = await client
    .rpc('admin_set_electricity_price', {
      p_period_month: entry.periodMonth,
      p_tier: entry.tier,
      p_price_lbp_per_kwh: entry.priceLbpPerKwh,
      p_source_url: entry.sourceUrl,
      p_reason: entry.reason,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseRateRecorded);
}

export interface FxEntry {
  rate: number;
  effectiveOn: string;
  sourceUrl: string;
  reason: string;
}

export interface SetFxClient {
  rpc(
    name: 'admin_set_fx_rate',
    args: { p_rate: number; p_effective_on: string; p_source_url: string; p_reason: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

export async function adminSetFxRate(
  client: SetFxClient,
  entry: FxEntry,
  signal: AbortSignal,
): Promise<RpcResult<RateRecorded>> {
  const answer = await client
    .rpc('admin_set_fx_rate', {
      p_rate: entry.rate,
      p_effective_on: entry.effectiveOn,
      p_source_url: entry.sourceUrl,
      p_reason: entry.reason,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseRateRecorded);
}
