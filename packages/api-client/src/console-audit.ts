// The console's audit-trail call (B20; 06 §8.2, §10): admin_entity_audit(entity, id), the 20 newest audit rows of one
// entity (a report, a contest or a member), newest first; moderator or admin with MFA, not audited. The answer is parsed with
// @cousj/schemas and settles as the other reads do (first-run-reads.ts): the server's parsed error (`forbidden`,
// `mfa_required`, `not_found`, `invalid_input`), a fault on the way, or the `unknown` error on a malformed answer.
// The caller owns the time limit and passes its abort signal.
import { parseEntityAudit, type AuditEntry } from '@cousj/schemas';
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
