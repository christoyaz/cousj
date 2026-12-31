// The console's car review calls (B59; 06 §9.13): the cars waiting, and one decision on one of them.
import {
  parseCategoryLitres,
  parseVehicleReviewDecision,
  parseVehicleReviews,
  type VehicleReview,
} from '@cousj/schemas';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

type DecideArgs = Database['public']['Functions']['admin_decide_vehicle_review']['Args'];

export interface VehicleReviewListClient {
  rpc(name: 'admin_list_vehicle_reviews'): { abortSignal(signal: AbortSignal): Pending };
}

export interface VehicleReviewDecideClient {
  rpc(
    name: 'admin_decide_vehicle_review',
    args: DecideArgs,
  ): { abortSignal(signal: AbortSignal): Pending };
}

export interface VehicleReviewDecision {
  vehicleId: string;
  /** The model and year the moderator was looking at: the server refuses a car changed since. */
  vehicleModelId: number;
  modelYear: number;
  decision: 'approve' | 'downgrade' | 'reject';
  /** The smaller category, for a downgrade only. */
  category?: string;
  reason: string;
}

/** The cars waiting for review, oldest first (a moderator or an admin with MFA). */
export async function adminListVehicleReviews(
  client: VehicleReviewListClient,
  signal: AbortSignal,
): Promise<RpcResult<VehicleReview[]>> {
  const answer = await client.rpc('admin_list_vehicle_reviews').abortSignal(signal);
  return settle(answer, signal, parseVehicleReviews);
}

export async function adminDecideVehicleReview(
  client: VehicleReviewDecideClient,
  input: VehicleReviewDecision,
  signal: AbortSignal,
) {
  const answer = await client
    .rpc('admin_decide_vehicle_review', {
      p_vehicle_id: input.vehicleId,
      p_vehicle_model_id: input.vehicleModelId,
      p_model_year: input.modelYear,
      p_decision: input.decision,
      p_reason: input.reason,
      ...(input.category === undefined ? {} : { p_category: input.category }),
    })
    .abortSignal(signal);
  return settle(answer, signal, parseVehicleReviewDecision);
}

/** The part of a client categoryLitres uses (feature-flags.ts says why it is not a narrower chain). */
export type CategoryLitresClient = Pick<SupabaseClient<Database>, 'from'>;

/** What each category burns, to offer only a lower one (the server checks it again). */
export async function categoryLitres(
  client: CategoryLitresClient,
  signal: AbortSignal,
): Promise<RpcResult<Record<string, number>>> {
  const answer = await client
    .from('vehicle_models')
    .select('category, l_per_100km')
    .eq('is_category_default', true)
    .abortSignal(signal);
  return settle(answer, signal, parseCategoryLitres);
}
