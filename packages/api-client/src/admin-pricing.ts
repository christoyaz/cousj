// The console's cost-share rules calls (B69; 06 §9.12). Admins with MFA only; the server checks every value. The
// caller owns the time limit and passes its abort signal.
import {
  parsePricingRules,
  parseRulesPublished,
  parseSharePreview,
  type PricingRules,
  type PricingRulesBody,
  type RulesPublished,
  type SharePreview,
  type ShareSample,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

export interface GetPricingClient {
  rpc(name: 'admin_get_pricing_settings'): { abortSignal(signal: AbortSignal): Pending };
}

export async function adminGetPricingSettings(
  client: GetPricingClient,
  signal: AbortSignal,
): Promise<RpcResult<PricingRules>> {
  const answer = await client.rpc('admin_get_pricing_settings').abortSignal(signal);
  return settle(answer, signal, parsePricingRules);
}

export interface PublishPricingClient {
  rpc(
    name: 'admin_publish_pricing_settings',
    args: { p_body: PricingRulesBody; p_expected_version: number; p_reason: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** `expectedVersion` is the one the form was filled from: a newer one in force answers `version_conflict`. */
export async function adminPublishPricingSettings(
  client: PublishPricingClient,
  body: PricingRulesBody,
  expectedVersion: number,
  reason: string,
  signal: AbortSignal,
): Promise<RpcResult<RulesPublished>> {
  const answer = await client
    .rpc('admin_publish_pricing_settings', {
      p_body: body,
      p_expected_version: expectedVersion,
      p_reason: reason,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseRulesPublished);
}

export interface PreviewShareClient {
  rpc(
    name: 'admin_preview_seat_share',
    args: { p_body: PricingRulesBody; p_sample: { [K in keyof ShareSample]: ShareSample[K] } },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** Prices a sample with rules as typed, published or not. It saves nothing. */
export async function adminPreviewSeatShare(
  client: PreviewShareClient,
  body: PricingRulesBody,
  sample: ShareSample,
  signal: AbortSignal,
): Promise<RpcResult<SharePreview>> {
  const answer = await client
    .rpc('admin_preview_seat_share', { p_body: body, p_sample: sample })
    .abortSignal(signal);
  return settle(answer, signal, parseSharePreview);
}
