// The console's audit-trail call (B20; 06 §8.2, §10): admin_entity_audit(entity, id), the 20 newest audit rows of one
// entity (a report, a contest or a member), newest first; moderator or admin with MFA, not audited. The answer is parsed with
// @cousj/schemas and settles as the other reads do (first-run-reads.ts): the server's parsed error (`forbidden`,
// `mfa_required`, `not_found`, `invalid_input`), a fault on the way, or the `unknown` error on a malformed answer.
// The caller owns the time limit and passes its abort signal.
import {
  parseAuditList,
  parseEntityAudit,
  type AuditCursor,
  type AuditEntry,
  type AuditList,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** The part of a client adminEntityAudit uses; a SupabaseClient typed with the generated Database has it. */
export interface EntityAuditClient {
  rpc(
    name: 'admin_entity_audit',
    args: { p_entity: string; p_entity_id: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The trail of one entity; `not_found` when it does not exist or the caller is a party to it. */
export async function adminEntityAudit(
  client: EntityAuditClient,
  entity: 'report' | 'dispute' | 'user',
  entityId: string,
  signal: AbortSignal,
): Promise<RpcResult<AuditEntry[]>> {
  return settle(
    await client
      .rpc('admin_entity_audit', { p_entity: entity, p_entity_id: entityId })
      .abortSignal(signal),
    signal,
    parseEntityAudit,
  );
}

/** The filters of the Audit log page (06 §9.11): Beirut dates, a staff member, an action prefix, an entity. */
export type AuditFilter = {
  from?: string;
  to?: string;
  actor_id?: string;
  action?: string;
  entity?: string;
  entity_id?: string;
};

/** The part of a client adminListAudit uses. */
export interface AuditListClient {
  rpc(
    name: 'admin_list_audit',
    args: { p_filter: AuditFilter; p_cursor: AuditCursor | null; p_limit: number },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** One page of the audit log, newest first; admins with MFA only, and the server audits each read. */
export async function adminListAudit(
  client: AuditListClient,
  request: { filter: AuditFilter; cursor: AuditCursor | null; limit: number },
  signal: AbortSignal,
): Promise<RpcResult<AuditList>> {
  const answer = await client
    .rpc('admin_list_audit', {
      p_filter: request.filter,
      p_cursor: request.cursor,
      p_limit: request.limit,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseAuditList);
}
