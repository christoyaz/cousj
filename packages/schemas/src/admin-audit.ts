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

// The console's Audit log list (C11, 06 §9.11): admin_list_audit's {rows, next_cursor}. Unlike the trail above, a row
// keeps its diff (the detail sheet shows it, escaped). A withheld row (the reader is a party, 06 R-11, or the entry's
// case was deleted after 12 months, so nobody can tell) has no actor, reason or diff, and is not the system's.
const cursor = z.object({ at, id: z.number().int() });

export type AuditCursor = z.infer<typeof cursor>;

const listRow = z
  .object({
    id: z.number().int(),
    at,
    actor,
    action: z.string().min(1),
    entity: z.string(),
    entity_id: z.string(),
    reason: z.string().nullable(),
    diff: z.record(z.string(), z.unknown()).nullable(),
    withheld: z.boolean(),
  })
  .transform((value) => ({
    id: value.id,
    at: value.at,
    actor: value.withheld ? ({ kind: 'withheld' } as const) : value.actor,
    action: value.action,
    entity: value.entity,
    entityId: value.entity_id,
    reason: value.reason,
    diff: value.diff,
  }));

export type AuditListRow = z.infer<typeof listRow>;

const list = z
  .object({ rows: z.array(listRow), next_cursor: cursor.nullable() })
  .transform((value) => ({ rows: value.rows, nextCursor: value.next_cursor }));

export type AuditList = z.infer<typeof list>;

/** One page of the audit log; null for a malformed answer. */
export function parseAuditList(answer: unknown): AuditList | null {
  const parsed = list.safeParse(answer);
  return parsed.success ? parsed.data : null;
}
