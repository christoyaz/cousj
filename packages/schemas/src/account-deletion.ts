// The account deletion's two answers (B43 part 5d; 05 M61; 03 §3.18). get_deletion_blockers() lists what the
// member must still finish or wait for (a trip in progress: finish it; an open dispute: staff decide it); the
// answer of request_account_deletion() says when the deletion was asked, when it is due (ten days after, at the
// latest) and what still waits. A malformed answer is null, never a partial value; an unknown blocker kind is
// malformed (the screen could not tell the member what to do).
import { z } from 'zod';

export type DeletionBlockerKind = 'trip_in_progress' | 'open_dispute';
export type DeletionBlockerAction = 'finish_trip' | 'wait_for_staff';

export interface DeletionBlocker {
  kind: DeletionBlockerKind;
  /** The trip or the dispute. */
  id: string;
  action: DeletionBlockerAction;
}

export interface DeletionRequest {
  requestedAt: string;
  dueAt: string;
  blockers: DeletionBlocker[];
}

const instant = z.iso.datetime({ offset: true });

const blocker = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('trip_in_progress'), id: z.uuid(), action: z.literal('finish_trip') }),
  z.object({ kind: z.literal('open_dispute'), id: z.uuid(), action: z.literal('wait_for_staff') }),
]);
const blockers = z.array(blocker);

const request = z.object({ requested_at: instant, due_at: instant, blockers });

export function parseDeletionBlockers(answer: unknown): DeletionBlocker[] | null {
  const parsed = blockers.safeParse(answer);
  return parsed.success
    ? parsed.data.map((b) => ({ kind: b.kind, id: b.id, action: b.action }))
    : null;
}

export function parseDeletionRequest(answer: unknown): DeletionRequest | null {
  const parsed = request.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  return {
    requestedAt: d.requested_at,
    dueAt: d.due_at,
    blockers: d.blockers.map((b) => ({ kind: b.kind, id: b.id, action: b.action })),
  };
}
