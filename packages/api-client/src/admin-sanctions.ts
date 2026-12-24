// The console's sanction calls (B40; 06 §9.3, §10; 09 §2.6): find a member (admin_search_users), read one
// (admin_get_user), preview a step (admin_preview_sanction, nothing written), apply it (admin_apply_sanction) and
// lift a suspension (admin_lift_sanction). Each answer is parsed with @cousj/schemas and settles as the other calls
// do (first-run-reads.ts): the server's parsed error (`forbidden`, `involved_party`, `invalid_state`), a fault on
// the way, or the `unknown` error on a malformed answer. The caller owns the time limit and passes its abort signal.
import {
  parseSanctionApplied,
  parseSanctionLifted,
  parseSanctionMember,
  parseSanctionPreview,
  parseSanctionSearch,
  type SanctionAction,
  type SanctionReasonCode,
  type SanctionApplied,
  type SanctionLifted,
  type SanctionMember,
  type SanctionPreview,
  type SanctionSearch,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

type Call<Name extends string, Args> = {
  rpc(name: Name, args: Args): { abortSignal(signal: AbortSignal): Pending };
};

export type SearchMembersClient = Call<'admin_search_users', { p_mode: string; p_query: string }>;
export type GetMemberClient = Call<'admin_get_user', { p_user_id: string }>;
export type PreviewSanctionClient = Call<
  'admin_preview_sanction',
  { p_user_id: string; p_action: string }
>;
export type ApplySanctionClient = Call<
  'admin_apply_sanction',
  {
    p_user_id: string;
    p_action: string;
    p_reason: string;
    p_user_message?: string;
    p_report_ids: string[];
    p_client_request_id: string;
    p_reason_code?: string;
  }
>;
export type LiftSanctionClient = Call<
  'admin_lift_sanction',
  { p_moderation_action_id: string; p_reason: string; p_client_request_id: string }
>;

/** The member search (moderator or admin, MFA): `email` is a whole address, `name` a fragment of three or more characters. */
export async function adminSearchMembers(
  client: SearchMembersClient,
  input: { mode: 'name' | 'email'; query: string },
  signal: AbortSignal,
): Promise<RpcResult<SanctionSearch>> {
  const answer = await client
    .rpc('admin_search_users', { p_mode: input.mode, p_query: input.query })
    .abortSignal(signal);
  return settle(answer, signal, parseSanctionSearch);
}

/** One member's name, account state and the end of a suspension (audited as user.view). */
export async function adminGetMember(
  client: GetMemberClient,
  userId: string,
  signal: AbortSignal,
): Promise<RpcResult<SanctionMember>> {
  const answer = await client.rpc('admin_get_user', { p_user_id: userId }).abortSignal(signal);
  return settle(answer, signal, parseSanctionMember);
}

/** What a step would do and the ladder's suggestion; nothing is written. */
export async function adminPreviewSanction(
  client: PreviewSanctionClient,
  userId: string,
  action: SanctionAction,
  signal: AbortSignal,
): Promise<RpcResult<SanctionPreview>> {
  const answer = await client
    .rpc('admin_preview_sanction', { p_user_id: userId, p_action: action })
    .abortSignal(signal);
  return settle(answer, signal, parseSanctionPreview);
}

export interface SanctionInput {
  userId: string;
  action: SanctionAction;
  /** 10 to 500 characters, staff only. */
  reason: string;
  /** The optional message to the member (at most 300), or null. */
  userMessage: string | null;
  /** The reports this step closes; they must name the member (at most 20). */
  reportIds: readonly string[];
  /** The category the member is shown: a suspension or a ban; a warning has none. */
  reasonCode?: SanctionReasonCode;
  /** Made when the reason dialog opens and kept for each retry, so a repeat replays the request (03 §1.4). */
  clientRequestId: string;
}

/** Applies a warning or a suspension. The same request id replays the first answer. */
export async function adminApplySanction(
  client: ApplySanctionClient,
  input: SanctionInput,
  signal: AbortSignal,
): Promise<RpcResult<SanctionApplied>> {
  const answer = await client
    .rpc('admin_apply_sanction', {
      p_user_id: input.userId,
      p_action: input.action,
      p_reason: input.reason,
      ...(input.userMessage === null ? {} : { p_user_message: input.userMessage }),
      p_report_ids: [...input.reportIds],
      p_client_request_id: input.clientRequestId,
      ...(input.reasonCode === undefined ? {} : { p_reason_code: input.reasonCode }),
    })
    .abortSignal(signal);
  return settle(answer, signal, parseSanctionApplied);
}

/** Lifts a suspension early; the account is recomputed from what stands. The same request id replays the first answer. */
export async function adminLiftSanction(
  client: LiftSanctionClient,
  input: { actionId: string; reason: string; clientRequestId: string },
  signal: AbortSignal,
): Promise<RpcResult<SanctionLifted>> {
  const answer = await client
    .rpc('admin_lift_sanction', {
      p_moderation_action_id: input.actionId,
      p_reason: input.reason,
      p_client_request_id: input.clientRequestId,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseSanctionLifted);
}
