// The console's report calls (B40; 06 §9.3, §10; 09 §2.6): the two reads, admin_list_reports(filter, cursor, limit)
// for the queue and admin_get_report(id) for one report, and the four actions, admin_assign_report (take, release),
// admin_dismiss_report, admin_escalate_report and admin_reopen_report. The generated args type `p_assignee?: string`;
// a release sends a JSON null, which the SQL reads as release, so ReportActionClient widens it to `string | null`.
// Each answer is parsed with @cousj/schemas and settles as the other reads do (first-run-reads.ts): the server's parsed error (`forbidden`, `mfa_required`, `not_found`), a
// fault on the way, or the `unknown` error on a malformed answer. The caller owns the time limit.
import {
  parseDepartedLift,
  parseDepartedSanction,
  parsePhotoLink,
  parseRemovedContent,
  parseRemovedMessage,
  parseReportAction,
  parseReportConversation,
  parseReportDetail,
  parseReportList,
  parseSecurityCancel,
  type RemovedMessage,
  type ReportAction,
  type SecurityCancel,
  type ReportCategory,
  type ReportConversation,
  type ReportDetail,
  type ReportList,
  type ReportSource,
  type ReportStatus,
} from '@cousj/schemas';
import { parseRpcError } from '@cousj/schemas';
import type { Json } from './database.types.ts';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';
import { transportError } from './transport-error.ts';

/** What the queue's filters hold; whatever is left out takes the design's default (06 §9.3). */
export interface ReportFilter {
  status?: readonly ReportStatus[];
  escalated?: 'yes' | 'no' | 'any';
  category?: ReportCategory;
  source?: ReportSource;
  assigned?: 'me' | 'unassigned' | 'any';
}

export const DEFAULT_REPORT_STATUSES: readonly ReportStatus[] = ['open', 'in_review', 'escalated'];

/** The `p_filter` object: the default status set, escalated and assigned always; a category or a source only when chosen. */
export function reportFilterArgs(filter: ReportFilter): { [key: string]: Json } {
  return {
    status: [...(filter.status ?? DEFAULT_REPORT_STATUSES)],
    escalated: filter.escalated ?? 'any',
    ...(filter.category === undefined ? {} : { category: filter.category }),
    ...(filter.source === undefined ? {} : { source: filter.source }),
    assigned: filter.assigned ?? 'any',
  };
}

/** The part of a client adminListReports uses; a SupabaseClient typed with the generated Database has it. */
export interface ListReportsClient {
  rpc(
    name: 'admin_list_reports',
    args: { p_filter: { [key: string]: Json }; p_cursor?: string; p_limit: number },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client adminGetReport uses; a SupabaseClient typed with the generated Database has it. */
export interface GetReportClient {
  rpc(
    name: 'admin_get_report',
    args: { p_report_id: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

export interface ReportListRequest {
  filter: ReportFilter;
  /** The previous page's `nextCursor`; null for the first page. */
  cursor: string | null;
  limit: number;
}

/** One page of the queue (moderator or admin, MFA): escalated first, then oldest first. */
export async function adminListReports(
  client: ListReportsClient,
  { filter, cursor, limit }: ReportListRequest,
  signal: AbortSignal,
): Promise<RpcResult<ReportList>> {
  const args = {
    p_filter: reportFilterArgs(filter),
    ...(cursor === null ? {} : { p_cursor: cursor }),
    p_limit: limit,
  };
  return settle(
    await client.rpc('admin_list_reports', args).abortSignal(signal),
    signal,
    parseReportList,
  );
}

/** One report (audited `report.view`); not_found when it does not exist or the caller is a party to it. */
export async function adminGetReport(
  client: GetReportClient,
  reportId: string,
  signal: AbortSignal,
): Promise<RpcResult<ReportDetail>> {
  return settle(
    await client.rpc('admin_get_report', { p_report_id: reportId }).abortSignal(signal),
    signal,
    parseReportDetail,
  );
}

/** The part of a client the four report actions use; a SupabaseClient typed with the generated Database has it. */
export interface ReportActionClient {
  rpc(
    name: 'admin_assign_report',
    args: { p_report_id: string; p_assignee: string | null },
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'admin_dismiss_report' | 'admin_escalate_report' | 'admin_reopen_report',
    args: { p_report_id: string; p_reason: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/**
 * Takes a report for `assignee` (the caller; an admin may name another staff member) or releases it (`null`). No
 * reason: a workflow step (06 §9.3). The server decides who may and refuses with `forbidden`, `invalid_state` or
 * `involved_party`.
 */
export async function adminAssignReport(
  client: ReportActionClient,
  reportId: string,
  assignee: string | null,
  signal: AbortSignal,
): Promise<RpcResult<ReportAction>> {
  return settle(
    await client
      .rpc('admin_assign_report', { p_report_id: reportId, p_assignee: assignee })
      .abortSignal(signal),
    signal,
    parseReportAction,
  );
}

function reasoned(name: 'admin_dismiss_report' | 'admin_escalate_report' | 'admin_reopen_report') {
  return async (
    client: ReportActionClient,
    reportId: string,
    reason: string,
    signal: AbortSignal,
  ): Promise<RpcResult<ReportAction>> =>
    settle(
      await client.rpc(name, { p_report_id: reportId, p_reason: reason }).abortSignal(signal),
      signal,
      parseReportAction,
    );
}

/** Dismisses an in-review report (an escalated one: admin); the reason is 10 to 500 characters. */
export const adminDismissReport = reasoned('admin_dismiss_report');
/** Escalates an in-review report to the admins. */
export const adminEscalateReport = reasoned('admin_escalate_report');
/** Reopens a closed report (admin); an escalated one comes back escalated. */
export const adminReopenReport = reasoned('admin_reopen_report');

/** The part of a client the two calls on a deleted member's report use. */
export interface DepartedClient {
  rpc(
    name: 'admin_sanction_departed',
    args: { p_report_id: string; p_action: string; p_reason: string },
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'admin_lift_departed_ban',
    args: { p_report_id: string; p_reason: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** Decides a report about a member whose account is gone (a ban: admin with a recent sign-in). */
export async function adminSanctionDeparted(
  client: DepartedClient,
  reportId: string,
  action: 'warn' | 'suspend_7d' | 'suspend_30d' | 'ban',
  reason: string,
  signal: AbortSignal,
) {
  const args = { p_report_id: reportId, p_action: action, p_reason: reason };
  return settle(
    await client.rpc('admin_sanction_departed', args).abortSignal(signal),
    signal,
    parseDepartedSanction,
  );
}

/** Lifts a ban decided on a deleted member's report (admin with a recent sign-in). */
export async function adminLiftDepartedBan(
  client: DepartedClient,
  reportId: string,
  reason: string,
  signal: AbortSignal,
) {
  const args = { p_report_id: reportId, p_reason: reason };
  return settle(
    await client.rpc('admin_lift_departed_ban', args).abortSignal(signal),
    signal,
    parseDepartedLift,
  );
}

/** The part of a client the conversation calls use; a SupabaseClient typed with the generated Database has it. */
export interface ReportConversationClient {
  rpc(
    name: 'admin_get_report_conversation',
    args: { p_report_id: string; p_reason: string },
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'admin_remove_message',
    args: {
      p_report_id: string;
      p_message_id: number;
      p_reason: string;
      p_client_request_id: string;
    },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The report's attached conversation; every call is audited, so the reason is 10 to 500 characters. */
export async function adminGetReportConversation(
  client: ReportConversationClient,
  reportId: string,
  reason: string,
  signal: AbortSignal,
): Promise<RpcResult<ReportConversation>> {
  return settle(
    await client
      .rpc('admin_get_report_conversation', { p_report_id: reportId, p_reason: reason })
      .abortSignal(signal),
    signal,
    parseReportConversation,
  );
}

export interface RemoveMessageRequest {
  reportId: string;
  messageId: string;
  reason: string;
  /** Replays the same removal when sent again. */
  clientRequestId: string;
}

/** Hides one message of the report's conversation from both members (the report must be taken). */
export async function adminRemoveMessage(
  client: ReportConversationClient,
  { reportId, messageId, reason, clientRequestId }: RemoveMessageRequest,
  signal: AbortSignal,
): Promise<RpcResult<RemovedMessage>> {
  return settle(
    await client
      .rpc('admin_remove_message', {
        p_report_id: reportId,
        p_message_id: Number(messageId),
        p_reason: reason,
        p_client_request_id: clientRequestId,
      })
      .abortSignal(signal),
    signal,
    parseRemovedMessage,
  );
}

/** The part of a client adminGetReportPhoto uses. */
export interface ReportPhotoClient {
  functions: {
    invoke(
      name: 'get-media-url',
      options: { body: Record<string, string>; signal: AbortSignal },
    ): Promise<{ data: unknown; error: unknown; response?: Response }>;
  };
}

/** The function's own refusal is `{ code, detail }`; anything else is read as it came. */
async function refusalBody(response: Response): Promise<unknown> {
  try {
    const body = JSON.parse(await response.text()) as { code?: unknown; detail?: unknown } | null;
    if (typeof body?.code !== 'string') return body;
    return {
      message: body.code,
      details: body.detail === undefined ? null : JSON.stringify(body.detail),
      hint: `errors.${body.code}`,
    };
  } catch {
    return { message: '' };
  }
}

/** A 10-minute link to the photo a report kept (audited `report.view`); `invalid_state` once the report is closed. */
export async function adminGetReportPhoto(
  client: ReportPhotoClient,
  reportId: string,
  signal: AbortSignal,
): Promise<RpcResult<{ url: string }>> {
  const { data, error, response } = await client.functions.invoke('get-media-url', {
    body: { kind: 'report_photo', report_id: reportId },
    signal,
  });
  if (error === null || error === undefined) {
    return settle({ data, error: null, status: 200 }, signal, parsePhotoLink);
  }
  if (response === undefined) {
    return settle({ data: null, error, status: 0 }, signal, parsePhotoLink);
  }
  const body = await refusalBody(response);
  return {
    data: null,
    error: transportError(body, response.status, signal) ?? parseRpcError(body),
  };
}

/** The part of a client adminRemovePhoto uses. */
export interface RemovePhotoClient {
  rpc(
    name: 'admin_remove_content',
    args: {
      p_kind: string;
      p_target_id: string;
      p_reason: string;
      p_user_message?: string;
      p_report_ids: string[];
      p_client_request_id: string;
    },
  ): { abortSignal(signal: AbortSignal): Pending };
}

export interface RemovePhotoRequest {
  memberId: string;
  reportId: string;
  reason: string;
  /** Shown to the member; null for the standard text alone. */
  userMessage: string | null;
  clientRequestId: string;
}

/** Removes the reported member's current profile photo (the report must be taken). */
export async function adminRemovePhoto(
  client: RemovePhotoClient,
  { memberId, reportId, reason, userMessage, clientRequestId }: RemovePhotoRequest,
  signal: AbortSignal,
): Promise<RpcResult<{ actionId: string }>> {
  return settle(
    await client
      .rpc('admin_remove_content', {
        p_kind: 'profile_photo',
        p_target_id: memberId,
        p_reason: reason,
        ...(userMessage === null ? {} : { p_user_message: userMessage }),
        p_report_ids: [reportId],
        p_client_request_id: clientRequestId,
      })
      .abortSignal(signal),
    signal,
    parseRemovedContent,
  );
}

/** The part of a client adminSecurityCancel uses; a SupabaseClient typed with the generated Database has it. */
export interface SecurityCancelClient {
  rpc(
    name: 'admin_security_cancel',
    args: {
      p_trip_id: string;
      p_scope: string;
      p_reason: string;
      p_user_message?: string;
      p_report_ids: string[];
      p_client_request_id: string;
    },
  ): { abortSignal(signal: AbortSignal): Pending };
}

export interface SecurityCancelRequest {
  tripId: string;
  /** This trip, or it and every coming trip of its series (which ends). */
  scope: 'occurrence' | 'series_future';
  reason: string;
  /** Shown to the driver, the passengers and the requesters; null for the standard text alone. */
  userMessage: string | null;
  /** Reports this cancel answers; each stays open. */
  reportIds: readonly string[];
  clientRequestId: string;
}

/** Cancels a trip for safety (06 §9.3): moderator or admin with MFA; `involved_party` when the caller is one. */
export async function adminSecurityCancel(
  client: SecurityCancelClient,
  { tripId, scope, reason, userMessage, reportIds, clientRequestId }: SecurityCancelRequest,
  signal: AbortSignal,
): Promise<RpcResult<SecurityCancel>> {
  return settle(
    await client
      .rpc('admin_security_cancel', {
        p_trip_id: tripId,
        p_scope: scope,
        p_reason: reason,
        ...(userMessage === null ? {} : { p_user_message: userMessage }),
        p_report_ids: [...reportIds],
        p_client_request_id: clientRequestId,
      })
      .abortSignal(signal),
    signal,
    parseSecurityCancel,
  );
}

export { REPORT_CATEGORIES, REPORT_SOURCES, REPORT_STATUSES } from '@cousj/schemas';
