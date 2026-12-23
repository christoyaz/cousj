// The audit trail of one entity as the console reads it (B20; 06 §8.2 AuditTrail, §10): the rows of
// admin_entity_audit, as 20261222020000_b20_entity_audit.sql builds them: {action, actor, at, diff, reason}, newest
// first. A parsed row keeps just what the block shows: what happened, who did it, when, and the reason. The diff stays
// out on purpose (a key the server adds later never reaches a page). The actor is the system (null), a member
// ({user_id, display_name}) or an actor with no profile any more (both null, a deleted account). A malformed answer is null.
import { z } from 'zod';

const at = z.iso.datetime({ offset: true });

/** The system, a member by name, or an actor whose account is gone. */
export type AuditActor =
  { kind: 'system' } | { kind: 'deleted' } | { kind: 'member'; id: string; displayName: string };

const actor = z
  .object({ user_id: z.uuid().nullable(), display_name: z.string().nullable() })
  .nullable()
  .transform((value): AuditActor => {
    if (value === null) return { kind: 'system' };
    if (value.user_id === null || value.display_name === null) return { kind: 'deleted' };
    return { kind: 'member', id: value.user_id, displayName: value.display_name };
  });

const entry = z
  .object({ action: z.string().min(1), at, actor, reason: z.string().nullable() })
  .transform((value) => ({
    action: value.action,
    at: value.at,
    actor: value.actor,
    reason: value.reason,
  }));

export type AuditEntry = z.infer<typeof entry>;

/** The rows of one entity's trail in the server's order (newest first); null for a malformed answer. */
export function parseEntityAudit(answer: unknown): AuditEntry[] | null {
  const parsed = z.array(entry).safeParse(answer);
  return parsed.success ? parsed.data : null;
}
