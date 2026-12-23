// The console's two contest reads (B42; 06 §9.4, §10; 09 §2.6): admin_list_disputes(), one keyset page of the
// contests queue under a filter, and admin_get_dispute(), one contest with its timeline (audited as
// dispute.view). Each answer is parsed with @cousj/schemas and settles as the other reads do
// (first-run-reads.ts): the server's parsed error (`forbidden`, `mfa_required`, `not_found`), a fault on the
// way, or the `unknown` error on a malformed answer. The caller owns the time limit and passes its abort signal.
import {
  decodeDisputeCursor,
  parseDisputeDetail,
  parseDisputeList,
  parseDisputeResolution,
  type DisputeCursor,
  type DisputeDetail,
  type DisputePage,
  type DisputeResolution,
  type RpcError,
} from '@cousj/schemas';
import type { Database } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** The queue's filters (06 §9.4). `status: null` is every status; an absent status is the open queue. */
// A type alias, not an interface: it must fit the generated `Json` argument (an interface has no index signature).
export type DisputeFilter = {
  status: 'open' | 'decided' | 'withdrawn' | null;
  subject?: string;
  decision?: string;
};

export interface DisputeListInput {
  filter: DisputeFilter;
  /** The previous page's `nextCursor` (the table's text), or null for the first page. */
  cursor: string | null;
  /** 1 to 50 (the server moves a value outside to the bound). */
  limit: number;
}

/** The part of a client adminListDisputes uses; a SupabaseClient typed with the generated Database has it. */
export interface DisputeListClient {
  rpc(
    name: 'admin_list_disputes',
    args: { p_filter: DisputeFilter; p_cursor?: DisputeCursor; p_limit: number },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client adminGetDispute uses; a SupabaseClient typed with the generated Database has it. */
export interface DisputeGetClient {
  rpc(
    name: 'admin_get_dispute',
    args: { p_dispute_id: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

const BAD_CURSOR: RpcError = { code: 'invalid_input', params: {}, hint: 'errors.invalid_input' };

/** One page of the contests queue, oldest first (a moderator or an admin with MFA). */
export async function adminListDisputes(
  client: DisputeListClient,
  input: DisputeListInput,
  signal: AbortSignal,
): Promise<RpcResult<DisputePage>> {
  const cursor = input.cursor === null ? null : decodeDisputeCursor(input.cursor);
  if (input.cursor !== null && cursor === null) return { data: null, error: BAD_CURSOR };
  const answer = await client
    .rpc('admin_list_disputes', {
      p_filter: input.filter,
      ...(cursor === null ? {} : { p_cursor: cursor }),
      p_limit: input.limit,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseDisputeList);
}

/** One contest with its booking's timeline (audited as dispute.view). */
export async function adminGetDispute(
  client: DisputeGetClient,
  disputeId: string,
  signal: AbortSignal,
): Promise<RpcResult<DisputeDetail>> {
  const answer = await client
    .rpc('admin_get_dispute', { p_dispute_id: disputeId })
    .abortSignal(signal);
  return settle(answer, signal, parseDisputeDetail);
}

type ResolveArgs = Database['public']['Functions']['admin_resolve_dispute']['Args'];

// The generated types make every argument without a SQL default required and non-null. v1 sends no amount and the
// message is optional, and a trip-level late-arrival contest ends no booking, so these three are widened to null
// and nothing else; the marks list is the typed one.
type AdminResolveArgs = Omit<
  ResolveArgs,
  'p_driver_amount_minor' | 'p_user_message' | 'p_marks' | 'p_booking_status'
> & {
  p_driver_amount_minor: null;
  p_user_message: string | null;
  p_marks: DisputeMarkDecision[];
  p_booking_status: ResolveArgs['p_booking_status'] | null;
};

/** The part of a client adminResolveDispute uses; a SupabaseClient typed with the generated Database has it. */
export interface DisputeResolveClient {
  rpc(
    name: 'admin_resolve_dispute',
    args: AdminResolveArgs,
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** One pending mark and what the decision does to it. */
export type DisputeMarkDecision = { event_id: number; decision: 'confirm' | 'void' };

export interface DisputeResolutionInput {
  disputeId: string;
  /** 02's `dispute_decision` (the server refuses one the contest's subject does not allow). */
  decision: ResolveArgs['p_decision'];
  /**
   * The booking's end state (`no_show`, `driver_no_show`, `completed`, `cancelled_by_system`); null, as a JSON null,
   * for a trip-level late-arrival contest, which has no booking (the server refuses a state for it).
   */
  bookingStatus: ResolveArgs['p_booking_status'] | null;
  /** Every pending mark of the booking, each with its decision, exactly as `admin_get_dispute` lists them. */
  marks: readonly DisputeMarkDecision[];
  reason: string;
  /** The optional message to the members told of the outcome (both, or the driver alone for a late contest), or null. */
  userMessage: string | null;
  /** Made when the reason dialog opens and kept for each retry, so a repeat replays the request (03 §1.4). */
  clientRequestId: string;
}

/**
 * Decides one open contest (a moderator or an admin with MFA). No amount is sent: v1 holds no money (X6 brings it),
 * so `p_driver_amount_minor` is a JSON null, never absent. The same request id replays the first answer.
 */
export async function adminResolveDispute(
  client: DisputeResolveClient,
  input: DisputeResolutionInput,
  signal: AbortSignal,
): Promise<RpcResult<DisputeResolution>> {
  const answer = await client
    .rpc('admin_resolve_dispute', {
      p_dispute_id: input.disputeId,
      p_decision: input.decision,
      p_booking_status: input.bookingStatus,
      p_driver_amount_minor: null,
      p_marks: input.marks.map((m) => ({ event_id: m.event_id, decision: m.decision })),
      p_reason: input.reason,
      p_user_message: input.userMessage,
      p_client_request_id: input.clientRequestId,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseDisputeResolution);
}
